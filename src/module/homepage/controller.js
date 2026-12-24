import { getDB } from "../../config/db.js";
import { products, serializeProducts, productSlug } from "../product/model.js";
import { reviews } from "../review/model.js";

const PRODUCT_PROJECTION = {
  _id: 1,
  name: 1,
  slug: 1,
  thumbnail: 1,
  category: 1,
  price: 1,
  discountPrice: 1,
  sellerName: 1,
  ratingAverage: 1,
  ratingCount: 1,
  totalSales: 1,
};

// Homepage product cards use the same public shape as GET /products
function toHomepageProduct(product) {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug || productSlug(product.name, product.id),
    thumbnail: product.thumbnail,
    category: product.category,
    categoryName: product.categoryName,
    price: product.price,
    discountPrice: product.discountPrice ?? null,
    sellerName: product.sellerName,
    ratingAverage: product.ratingAverage ?? 0,
    ratingCount: product.ratingCount ?? 0,
    totalSales: product.totalSales ?? 0,
  };
}

const TRENDING_LIMIT = 8;
const CREATOR_LIMIT = 6;
const REVIEW_LIMIT = 6;

let indexesReady;

// Create homepage indexes once per server instance, skipping existing ones
function ensureIndexes() {
  if (indexesReady) return;

  const db = getDB();
  const specs = [
    {
      collection: "products",
      key: { status: 1, totalSales: -1, ratingAverage: -1 },
      name: "homepage_status_sales_rating",
    },
    { collection: "products", key: { status: 1, createdAt: -1 }, name: "status_createdAt" },
    { collection: "reviews", key: { createdAt: -1 }, name: "homepage_createdAt" },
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
    console.error("Homepage index error:", error.message);
  });
}

// GET /homepage/featured-products  (best rated approved products)
export async function getFeaturedProducts(req, res, next) {
  try {
    ensureIndexes();
    // Missing rating fields sort last like zeros in MongoDB descending order
    const items = await products()
      .find({ status: "approved" }, { projection: PRODUCT_PROJECTION })
      .sort({
        ratingAverage: -1,
        ratingCount: -1,
        totalSales: -1,
        createdAt: -1,
        _id: -1,
      })
      .limit(6)
      .toArray();

    const data = (await serializeProducts(items)).map(toHomepageProduct);
    res.json({ data });
  } catch (error) {
    next(error);
  }
}

// GET /homepage/trending-products  (approved products with paid sales, best sellers first)
export async function getTrendingProducts(req, res, next) {
  try {
    ensureIndexes();
    // totalSales is incremented only by the verified Stripe webhook for paid orders
    const items = await products()
      .find(
        { status: "approved", totalSales: { $gt: 0 } },
        { projection: PRODUCT_PROJECTION }
      )
      .sort({
        totalSales: -1,
        ratingAverage: -1,
        createdAt: -1,
        _id: -1,
      })
      .limit(TRENDING_LIMIT)
      .toArray();

    const data = (await serializeProducts(items)).map(toHomepageProduct);
    res.json({ data });
  } catch (error) {
    next(error);
  }
}

// GET /homepage/featured-creators  (active sellers with the most approved products)
export async function getFeaturedCreators(req, res, next) {
  try {
    ensureIndexes();
    const data = await products()
      .aggregate([
        { $match: { status: "approved" } },
        {
          $group: {
            _id: "$sellerId",
            productCount: { $sum: 1 },
            totalSales: { $sum: { $ifNull: ["$totalSales", 0] } },
          },
        },
        { $sort: { productCount: -1, totalSales: -1, _id: -1 } },
        { $limit: CREATOR_LIMIT },
        {
          $lookup: {
            from: "user",
            let: { sellerId: "$_id" },
            pipeline: [
              { $match: { role: "seller", status: { $ne: "blocked" } } },
              { $match: { $expr: { $eq: [{ $toString: "$_id" }, "$$sellerId"] } } },
            ],
            as: "seller",
          },
        },
        { $match: { "seller.0": { $exists: true } } },
        {
          $project: {
            _id: 0,
            id: { $toString: "$_id" },
            image: { $ifNull: [{ $arrayElemAt: ["$seller.image", 0] }, null] },
            name: {
              $ifNull: [
                { $arrayElemAt: ["$seller.sellerApplication.storeName", 0] },
                { $arrayElemAt: ["$seller.name", 0] },
              ],
            },
            publishedProductCount: "$productCount",
          },
        },
      ])
      .toArray();

    res.json({ data });
  } catch (error) {
    next(error);
  }
}

// GET /homepage/customer-reviews  (newest verified reviews for approved products)
export async function getCustomerReviews(req, res, next) {
  try {
    ensureIndexes();
    // Removed reviews are hard-deleted, so every stored review is visible
    const data = await reviews()
      .aggregate([
        { $match: { verifiedPurchase: { $ne: false } } },
        {
          $lookup: {
            from: "products",
            localField: "productId",
            foreignField: "_id",
            as: "product",
          },
        },
        { $match: { "product.0.status": "approved" } },
        { $sort: { createdAt: -1, _id: -1 } },
        { $limit: REVIEW_LIMIT },
        {
          $project: {
            _id: 0,
            id: { $toString: "$_id" },
            reviewerName: "$buyerName",
            rating: 1,
            comment: 1,
            productId: { $toString: "$productId" },
            productName: { $arrayElemAt: ["$product.name", 0] },
            productThumbnail: {
              $ifNull: [{ $arrayElemAt: ["$product.thumbnail", 0] }, null],
            },
            verifiedPurchase: true,
            createdAt: 1,
          },
        },
      ])
      .toArray();

    res.json({ data });
  } catch (error) {
    next(error);
  }
}
