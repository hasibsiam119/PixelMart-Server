import { getDB } from "../../config/db.js";

let indexesReady;
let moderationIndexesReady;

export function reviews() {
  const collection = getDB().collection("reviews");

  // One review per buyer per product, and fast product review listings
  if (!indexesReady) {
    indexesReady = collection
      .createIndexes([
        { key: { productId: 1, buyerId: 1 }, name: "product_buyer_unique", unique: true },
        { key: { productId: 1, createdAt: -1 }, name: "product_createdAt" },
        { key: { buyerId: 1, createdAt: -1 }, name: "buyer_createdAt" },
      ])
      .catch((error) => {
        indexesReady = undefined;
        console.error("Review index error:", error.message);
      });
  }

  return collection;
}

// Audit trail for reviews removed by admins
export function reviewModerations() {
  const collection = getDB().collection("reviewModerations");

  if (!moderationIndexesReady) {
    moderationIndexesReady = collection
      .createIndexes([
        { key: { reviewId: 1 }, name: "reviewId" },
        { key: { moderatedAt: -1 }, name: "moderatedAt" },
      ])
      .catch((error) => {
        moderationIndexesReady = undefined;
        console.error("Review moderation index error:", error.message);
      });
  }

  return collection;
}

// Public shape: reviewer name/image only, never private account fields
export function toReview(doc) {
  return {
    id: doc._id.toString(),
    productId: doc.productId.toString(),
    rating: doc.rating,
    comment: doc.comment,
    verifiedPurchase: doc.verifiedPurchase !== false,
    reviewer: {
      id: doc.buyerId,
      name: doc.buyerName,
      image: doc.buyerImage ?? null,
    },
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

// Recalculate the product rating from all its verified reviews
export async function refreshProductRating(productId) {
  const [stats] = await reviews()
    .aggregate([
      { $match: { productId, verifiedPurchase: { $ne: false } } },
      { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
    ])
    .toArray();

  const ratingAverage = stats ? Math.round(stats.average * 100) / 100 : 0;
  const ratingCount = stats?.count ?? 0;

  await getDB()
    .collection("products")
    .updateOne({ _id: productId }, { $set: { ratingAverage, ratingCount } });

  return { ratingAverage, ratingCount };
}
