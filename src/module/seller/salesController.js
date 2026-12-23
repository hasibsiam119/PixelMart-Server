import { COMMISSION_RATE } from "../order/pricing.js";
import { orders } from "../order/model.js";
import { getPagination, pageResult } from "../../utils/pagination.js";

const NET_EARNINGS_RATE = Math.round((1 - COMMISSION_RATE) * 10000) / 10000;

// Optional from/startDate and to/endDate filters on the paid date
export function parseDateRange(query) {
  const rawFrom = query.from ?? query.startDate;
  const rawTo = query.to ?? query.endDate;
  const paidAt = {};

  if (rawFrom !== undefined && rawFrom !== "") {
    const from = new Date(rawFrom);
    if (Number.isNaN(from.getTime())) return { error: "from must be a valid date" };
    paidAt.$gte = from;
  }

  if (rawTo !== undefined && rawTo !== "") {
    const to = new Date(rawTo);
    if (Number.isNaN(to.getTime())) return { error: "to must be a valid date" };
    paidAt.$lte = to;
  }

  if (paidAt.$gte && paidAt.$lte && paidAt.$gte > paidAt.$lte) {
    return { error: "from must be before to" };
  }

  return { filter: Object.keys(paidAt).length > 0 ? { paidAt } : {} };
}

// Shared paid sale rows for the Sales and Earnings APIs
export function sellerSaleStages(sellerId, dateFilter = {}) {
  const match = { paymentStatus: "paid", "items.sellerId": sellerId };
  if (dateFilter.paidAt) match.paidAt = dateFilter.paidAt;

  const quantity = { $ifNull: ["$items.quantity", 1] };

  return [
    { $match: match },
    { $unwind: "$items" },
    { $match: { "items.sellerId": sellerId } },
    {
      $project: {
        _id: 0,
        orderId: { $toString: "$_id" },
        productId: { $toString: "$items.productId" },
        name: "$items.name",
        thumbnail: "$items.thumbnail",
        purchasedAt: { $ifNull: ["$paidAt", "$createdAt"] },
        quantity,
        grossSale: {
          $round: [{ $multiply: ["$items.price", quantity] }, 2],
        },
        commission: {
          $round: [{ $multiply: ["$items.price", quantity, COMMISSION_RATE] }, 2],
        },
        netEarnings: {
          $round: [{ $multiply: ["$items.price", quantity, NET_EARNINGS_RATE] }, 2],
        },
      },
    },
  ];
}

// GET /seller/sales?from=&to=&page=&limit=
export async function listSellerSales(req, res, next) {
  try {
    const range = parseDateRange(req.query);
    if (range.error) return res.status(400).json({ message: range.error });

    const pagination = getPagination(req.query);
    const [result = { items: [], total: [] }] = await orders()
      .aggregate([
        ...sellerSaleStages(req.user.id, range.filter),
        { $sort: { purchasedAt: -1, orderId: 1, productId: 1 } },
        {
          $facet: {
            items: [{ $skip: pagination.skip }, { $limit: pagination.limit }],
            total: [{ $count: "count" }],
          },
        },
      ])
      .toArray();

    const total = result.total[0]?.count ?? 0;
    res.json(pageResult(result.items, total, pagination));
  } catch (error) {
    next(error);
  }
}
