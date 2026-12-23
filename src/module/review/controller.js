import { toObjectId } from "../../utils/objectId.js";
import { getPagination, pageResult } from "../../utils/pagination.js";
import { orders } from "../order/model.js";
import { findApprovedProduct } from "../product/model.js";
import { reviews, toReview, refreshProductRating } from "./model.js";
import { validateReview } from "./validation.js";

async function hasPurchased(buyerId, productId) {
  const order = await orders().findOne(
    { buyerId, paymentStatus: "paid", "items.productId": productId },
    { projection: { _id: 1 } }
  );
  return Boolean(order);
}

// GET /products/:productId/reviews?page=&limit=  (public, verified buyers only)
export async function listReviews(req, res, next) {
  try {
    const product = await findApprovedProduct(req.params.productId);
    if (!product) return res.status(404).json({ message: "Product not found" });

    const pagination = getPagination(req.query);
    const filter = { productId: product._id, verifiedPurchase: { $ne: false } };

    const [items, total] = await Promise.all([
      reviews()
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .toArray(),
      reviews().countDocuments(filter),
    ]);

    res.json(pageResult(items.map(toReview), total, pagination));
  } catch (error) {
    next(error);
  }
}

// POST /products/:productId/reviews   body: { rating, comment }
export async function createReview(req, res, next) {
  try {
    const product = await findApprovedProduct(req.params.productId);
    if (!product) return res.status(404).json({ message: "Product not found" });

    if (product.sellerId === req.user.id) {
      return res.status(403).json({ message: "You cannot review your own product" });
    }

    const { error, value } = validateReview(req.body ?? {});
    if (error) return res.status(400).json({ message: error });

    if (!(await hasPurchased(req.user.id, product._id))) {
      return res.status(403).json({
        message: "Only buyers who purchased this product can review it",
        code: "NOT_PURCHASED",
      });
    }

    const now = new Date();
    const doc = {
      productId: product._id,
      buyerId: req.user.id,
      buyerName: req.user.name,
      buyerImage: req.user.image ?? null,
      rating: value.rating,
      comment: value.comment,
      verifiedPurchase: true,
      createdAt: now,
      updatedAt: now,
    };

    try {
      const result = await reviews().insertOne(doc);
      await refreshProductRating(product._id);
      res.status(201).json({
        message: "Review submitted",
        data: toReview({ ...doc, _id: result.insertedId }),
      });
    } catch (insertError) {
      if (insertError.code === 11000) {
        return res.status(409).json({ message: "You have already reviewed this product" });
      }
      throw insertError;
    }
  } catch (error) {
    next(error);
  }
}

// PATCH /products/:productId/reviews/:reviewId   body: { rating?, comment? }
export async function updateReview(req, res, next) {
  try {
    const productId = toObjectId(req.params.productId);
    const reviewId = toObjectId(req.params.reviewId);
    if (!productId || !reviewId) {
      return res.status(404).json({ message: "Review not found" });
    }

    const { error, value } = validateReview(req.body ?? {}, { partial: true });
    if (error) return res.status(400).json({ message: error });

    const existing = await reviews().findOne({ _id: reviewId, productId });
    if (!existing) return res.status(404).json({ message: "Review not found" });
    if (existing.buyerId !== req.user.id) {
      return res.status(403).json({ message: "You can only update your own review" });
    }

    const updatedAt = new Date();
    await reviews().updateOne(
      { _id: reviewId },
      { $set: { ...value, updatedAt } }
    );

    if (value.rating !== undefined && value.rating !== existing.rating) {
      await refreshProductRating(productId);
    }

    res.json({
      message: "Review updated",
      data: toReview({ ...existing, ...value, updatedAt }),
    });
  } catch (error) {
    next(error);
  }
}

// DELETE /products/:productId/reviews/:reviewId
export async function deleteReview(req, res, next) {
  try {
    const productId = toObjectId(req.params.productId);
    const reviewId = toObjectId(req.params.reviewId);
    if (!productId || !reviewId) {
      return res.status(404).json({ message: "Review not found" });
    }

    const existing = await reviews().findOne({ _id: reviewId, productId });
    if (!existing) return res.status(404).json({ message: "Review not found" });
    if (existing.buyerId !== req.user.id) {
      return res.status(403).json({ message: "You can only delete your own review" });
    }

    await reviews().deleteOne({ _id: reviewId });
    await refreshProductRating(productId);

    res.json({ message: "Review deleted" });
  } catch (error) {
    next(error);
  }
}
