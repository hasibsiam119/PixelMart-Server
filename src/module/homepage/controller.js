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

// GET /homepage/featured-products  (newest approved products)
export async function getFeaturedProducts(req, res, next) {
  try {
    const items = await products()
      .find({ status: "approved" }, { projection: PRODUCT_PROJECTION })
      .sort({ createdAt: -1, _id: -1 })
      .limit(6)
      .toArray();

    const data = (await serializeProducts(items)).map(toHomepageProduct);
    res.json({ data });
  } catch (error) {
    next(error);
  }
}

// GET /homepage/trending-products  (approved products, most paid sales first)
export async function getTrendingProducts(req, res, next) {
  try {
    // totalSales is incremented only by the verified Stripe webhook for paid orders
    const items = await products()
      .find({ status: "approved" }, { projection: PRODUCT_PROJECTION })
      .sort({ totalSales: -1, ratingAverage: -1, _id: 1 })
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
    const data = await getDB()
      .collection("user")
      .aggregate([
        { $match: { role: "seller", status: { $ne: "blocked" } } },
        {
          $lookup: {
            from: "products",
            let: { sellerId: { $toString: "$_id" } },
            pipeline: [
              { $match: { status: "approved" } },
              { $match: { $expr: { $eq: ["$sellerId", "$$sellerId"] } } },
              { $count: "count" },
            ],
            as: "published",
          },
        },
        {
          $project: {
            _id: 0,
            id: { $toString: "$_id" },
            image: { $ifNull: ["$image", null] },
            name: { $ifNull: ["$sellerApplication.storeName", "$name"] },
            publishedProductCount: {
              $ifNull: [{ $arrayElemAt: ["$published.count", 0] }, 0],
            },
          },
        },
        { $match: { publishedProductCount: { $gt: 0 } } },
        { $sort: { publishedProductCount: -1, id: 1 } },
        { $limit: CREATOR_LIMIT },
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
