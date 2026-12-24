import { getDB } from "../../config/db.js";
import { orders } from "../order/model.js";
import { products } from "../product/model.js";

let indexesReady;

// Create dashboard indexes once per server instance, skipping existing ones
function ensureIndexes() {
  if (indexesReady) return;

  const db = getDB();
  const specs = [
    { collection: "user", key: { role: 1 }, name: "dashboard_role" },
    { collection: "user", key: { createdAt: 1 }, name: "dashboard_createdAt" },
    { collection: "orders", key: { paymentStatus: 1, paidAt: -1 }, name: "dashboard_status_paidAt" },
    { collection: "products", key: { sellerId: 1, status: 1 }, name: "dashboard_seller_status" },
  ];

  indexesReady = (async () => {
    const names = [...new Set(specs.map((spec) => spec.collection))];
    await Promise.all(
      names.map(async (name) => {
        const collection = db.collection(name);
        const existing = await collection
          .listIndexes()
          .toArray()
          .catch(() => []);
        const keys = new Set(existing.map((index) => JSON.stringify(index.key)));
        const missing = specs.filter(
          (spec) => spec.collection === name && !keys.has(JSON.stringify(spec.key))
        );
        if (missing.length > 0) {
          await collection.createIndexes(
            missing.map(({ key, name: indexName }) => ({ key, name: indexName }))
          );
        }
      })
    );
  })().catch((error) => {
    indexesReady = undefined;
    console.error("Dashboard index error:", error.message);
  });
}

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

// Last 6 UTC months, oldest first, plus the first day of the oldest month
function lastSixMonths() {
  const now = new Date();
  const months = [];
  for (let i = 5; i >= 0; i -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push(date.toISOString().slice(0, 7));
  }
  return { months, start: new Date(`${months[0]}-01T00:00:00.000Z`) };
}

// Fill months with no data using zeros
function fillMonths(months, rows, mapper) {
  const byMonth = new Map(rows.map((row) => [row._id, row]));
  return months.map((month) => mapper(month, byMonth.get(month)));
}

// GET /dashboard/buyer
export async function getBuyerDashboard(req, res, next) {
  try {
    ensureIndexes();
    const buyerId = req.user.id;

    const [orderResult = {}] = await orders()
      .aggregate([
        { $match: { buyerId, paymentStatus: "paid" } },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  totalPurchases: { $sum: 1 },
                  totalSpent: { $sum: "$total" },
                  downloadableProducts: {
                    $sum: { $size: { $ifNull: ["$items", []] } },
                  },
                },
              },
            ],
            recentPurchases: [
              { $sort: { paidAt: -1, _id: -1 } },
              { $limit: 5 },
              {
                $project: {
                  _id: 0,
                  id: { $toString: "$_id" },
                  total: 1,
                  paidAt: 1,
                  items: {
                    $map: {
                      input: { $ifNull: ["$items", []] },
                      as: "item",
                      in: "$$item.name",
                    },
                  },
                },
              },
            ],
            recentDownloads: [
              { $unwind: "$items" },
              { $match: { "items.lastDownloadedAt": { $exists: true, $ne: null } } },
              { $sort: { "items.lastDownloadedAt": -1, _id: 1 } },
              { $limit: 5 },
              {
                $project: {
                  _id: 0,
                  productId: { $toString: "$items.productId" },
                  name: "$items.name",
                  thumbnail: "$items.thumbnail",
                  fileType: "$items.fileType",
                  lastDownloadedAt: "$items.lastDownloadedAt",
                },
              },
            ],
          },
        },
      ])
      .toArray();

    // Removed reviews are deleted from the collection, so every stored review is visible
    const [reviewResult] = await getDB()
      .collection("reviews")
      .aggregate([{ $match: { buyerId } }, { $count: "count" }])
      .toArray();

    const summary = orderResult.summary?.[0] ?? {};
    res.json({
      data: {
        totalPurchases: summary.totalPurchases ?? 0,
        totalSpent: round2(summary.totalSpent),
        downloadableProducts: summary.downloadableProducts ?? 0,
        totalReviews: reviewResult?.count ?? 0,
        recentPurchases: orderResult.recentPurchases ?? [],
        recentDownloads: orderResult.recentDownloads ?? [],
      },
    });
  } catch (error) {
    next(error);
  }
}

// GET /dashboard/seller
export async function getSellerDashboard(req, res, next) {
  try {
    ensureIndexes();
    const sellerId = req.user.id;
    const { months, start } = lastSixMonths();

    const [productResult = {}] = await products()
      .aggregate([
        { $match: { sellerId } },
        {
          $facet: {
            statusCounts: [
              {
                $group: {
                  _id: null,
                  totalProducts: { $sum: 1 },
                  approvedProducts: {
                    $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] },
                  },
                  pendingProducts: {
                    $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] },
                  },
                  rejectedProducts: {
                    $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] },
                  },
                },
              },
            ],
            rating: [
              { $match: { ratingCount: { $gt: 0 } } },
              {
                $group: {
                  _id: null,
                  weightedSum: {
                    $sum: {
                      $multiply: [{ $ifNull: ["$ratingAverage", 0] }, "$ratingCount"],
                    },
                  },
                  totalCount: { $sum: "$ratingCount" },
                },
              },
            ],
            bestSelling: [
              { $match: { totalSales: { $gt: 0 } } },
              { $sort: { totalSales: -1, _id: 1 } },
              { $limit: 5 },
              {
                $project: {
                  _id: 0,
                  id: { $toString: "$_id" },
                  name: 1,
                  thumbnail: 1,
                  price: 1,
                  totalSales: 1,
                },
              },
            ],
          },
        },
      ])
      .toArray();

    const [orderResult = {}] = await orders()
      .aggregate([
        { $match: { paymentStatus: "paid", "items.sellerId": sellerId } },
        { $unwind: "$items" },
        { $match: { "items.sellerId": sellerId } },
        {
          $facet: {
            totals: [
              {
                $group: {
                  _id: null,
                  totalSales: { $sum: 1 },
                  grossSales: { $sum: "$items.price" },
                  commission: { $sum: "$items.commission" },
                  estimatedEarnings: { $sum: "$items.sellerEarning" },
                },
              },
            ],
            monthly: [
              { $match: { paidAt: { $gte: start } } },
              {
                $group: {
                  _id: {
                    $dateToString: { format: "%Y-%m", date: "$paidAt", timezone: "UTC" },
                  },
                  sales: { $sum: 1 },
                  earnings: { $sum: { $ifNull: ["$items.sellerEarning", 0] } },
                },
              },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ])
      .toArray();

    const counts = productResult.statusCounts?.[0] ?? {};
    const rating = productResult.rating?.[0] ?? {};
    const totals = orderResult.totals?.[0] ?? {};

    res.json({
      data: {
        totalProducts: counts.totalProducts ?? 0,
        approvedProducts: counts.approvedProducts ?? 0,
        pendingProducts: counts.pendingProducts ?? 0,
        rejectedProducts: counts.rejectedProducts ?? 0,
        totalSales: totals.totalSales ?? 0,
        grossSales: round2(totals.grossSales),
        commission: round2(totals.commission),
        estimatedEarnings: round2(totals.estimatedEarnings),
        averageRating:
          rating.totalCount > 0 ? round2(rating.weightedSum / rating.totalCount) : 0,
        monthly: fillMonths(months, orderResult.monthly ?? [], (month, row) => ({
          month,
          sales: row?.sales ?? 0,
          earnings: round2(row?.earnings),
        })),
        bestSelling: productResult.bestSelling ?? [],
      },
    });
  } catch (error) {
    next(error);
  }
}

// GET /dashboard/admin
export async function getAdminDashboard(req, res, next) {
  try {
    ensureIndexes();
    const db = getDB();
    const { months, start } = lastSixMonths();

    const [[userResult = {}], [productResult = {}], [orderResult = {}]] = await Promise.all([
      db
        .collection("user")
        .aggregate([
          {
            $facet: {
              roles: [
                { $group: { _id: { $ifNull: ["$role", "buyer"] }, count: { $sum: 1 } } },
              ],
              totalUsers: [{ $count: "count" }],
              pendingSellers: [
                { $match: { "sellerApplication.status": "pending" } },
                { $count: "count" },
              ],
              registrations: [
                { $match: { createdAt: { $gte: start } } },
                {
                  $group: {
                    _id: {
                      $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "UTC" },
                    },
                    count: { $sum: 1 },
                  },
                },
                { $sort: { _id: 1 } },
              ],
            },
          },
        ])
        .toArray(),
      products()
        .aggregate([
          {
            $facet: {
              counts: [
                {
                  $group: {
                    _id: null,
                    totalProducts: { $sum: 1 },
                    pendingProducts: {
                      $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] },
                    },
                  },
                },
              ],
              categoryDistribution: [
                { $match: { status: "approved" } },
                { $group: { _id: "$category", count: { $sum: 1 } } },
                {
                  $lookup: {
                    from: "categories",
                    localField: "_id",
                    foreignField: "_id",
                    as: "category",
                  },
                },
                {
                  $project: {
                    _id: 0,
                    name: { $ifNull: [{ $arrayElemAt: ["$category.name", 0] }, "Unknown"] },
                    count: 1,
                  },
                },
                { $sort: { count: -1, name: 1 } },
              ],
            },
          },
        ])
        .toArray(),
      orders()
        .aggregate([
          { $match: { paymentStatus: "paid" } },
          {
            $facet: {
              totals: [
                {
                  $group: {
                    _id: null,
                    totalOrders: { $sum: 1 },
                    grossRevenue: { $sum: "$total" },
                  },
                },
              ],
              monthly: [
                { $match: { paidAt: { $gte: start } } },
                {
                  $group: {
                    _id: {
                      $dateToString: { format: "%Y-%m", date: "$paidAt", timezone: "UTC" },
                    },
                    orders: { $sum: 1 },
                    revenue: { $sum: "$total" },
                  },
                },
                { $sort: { _id: 1 } },
              ],
            },
          },
        ])
        .toArray(),
    ]);

    const roles = userResult.roles ?? [];
    const sellerRole = roles.find((row) => row._id === "seller");
    const buyerRole = roles.find((row) => row._id === "buyer");
    const counts = productResult.counts?.[0] ?? {};
    const totals = orderResult.totals?.[0] ?? {};
    const pendingProducts = counts.pendingProducts ?? 0;
    const pendingSellers = userResult.pendingSellers?.[0]?.count ?? 0;

    res.json({
      data: {
        totalUsers: userResult.totalUsers?.[0]?.count ?? 0,
        totalSellers: sellerRole?.count ?? 0,
        totalBuyers: buyerRole?.count ?? 0,
        totalProducts: counts.totalProducts ?? 0,
        pendingProducts,
        pendingSellers,
        pendingApprovals: pendingProducts + pendingSellers,
        totalOrders: totals.totalOrders ?? 0,
        grossRevenue: round2(totals.grossRevenue),
        monthly: fillMonths(months, orderResult.monthly ?? [], (month, row) => ({
          month,
          orders: row?.orders ?? 0,
          revenue: round2(row?.revenue),
        })),
        registrations: fillMonths(months, userResult.registrations ?? [], (month, row) => ({
          month,
          count: row?.count ?? 0,
        })),
        categoryDistribution: productResult.categoryDistribution ?? [],
      },
    });
  } catch (error) {
    next(error);
  }
}
