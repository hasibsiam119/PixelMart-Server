import { toObjectId } from "../../utils/objectId.js";
import { escapeRegex } from "../../utils/text.js";
import { getPagination, pageResult } from "../../utils/pagination.js";
import { reviews, reviewModerations, refreshProductRating } from "./model.js";

// GET /admin/reviews?search=&productId=&rating=&page=&limit=
export async function listAdminReviews(req, res, next) {
  try {
    const pagination = getPagination(req.query);
    const { search, productId, rating } = req.query;
    const match = {};

    if (productId !== undefined && productId !== "") {
      const id = toObjectId(productId);
      if (!id) return res.status(400).json({ message: "Invalid product id" });
      match.productId = id;
    }

    if (rating !== undefined && rating !== "") {
      const value = Number(rating);
      if (!Number.isInteger(value) || value < 1 || value > 5) {
        return res.status(400).json({ message: "Rating must be between 1 and 5" });
      }
      match.rating = value;
    }

    const pipeline = [
      { $match: match },
      {
        $lookup: {
          from: "products",
          localField: "productId",
          foreignField: "_id",
          as: "product",
        },
      },
    ];

    if (typeof search === "string" && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim().slice(0, 80)), "i");
      pipeline.push({
        $match: {
          $or: [{ buyerName: regex }, { comment: regex }, { "product.name": regex }],
        },
      });
    }

    pipeline.push({
      $facet: {
        items: [
          { $sort: { createdAt: -1, _id: -1 } },
          { $skip: pagination.skip },
          { $limit: pagination.limit },
          {
            $project: {
              _id: 0,
              id: { $toString: "$_id" },
              productId: { $toString: "$productId" },
              productName: { $arrayElemAt: ["$product.name", 0] },
              productThumbnail: { $arrayElemAt: ["$product.thumbnail", 0] },
              reviewerName: "$buyerName",
              rating: 1,
              comment: 1,
              verifiedPurchase: { $ne: ["$verifiedPurchase", false] },
              createdAt: 1,
              updatedAt: 1,
            },
          },
        ],
        total: [{ $count: "count" }],
      },
    });

    const [result = { items: [], total: [] }] = await reviews()
      .aggregate(pipeline)
      .toArray();

    const total = result.total[0]?.count ?? 0;
    res.json(pageResult(result.items, total, pagination));
  } catch (error) {
    next(error);
  }
}

// DELETE /admin/reviews/:id   body: { reason }
export async function deleteAdminReview(req, res, next) {
  try {
    const _id = toObjectId(req.params.id);
    if (!_id) return res.status(404).json({ message: "Review not found" });

    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!reason || reason.length > 500) {
      return res.status(400).json({
        message: "A moderation reason is required (max 500 characters)",
      });
    }

    const result = await reviews().findOneAndDelete({ _id });
    const review = result?.value ?? result;
    if (!review || !review._id) {
      return res.status(404).json({ message: "Review not found" });
    }

    const moderatedAt = new Date();
    await reviewModerations().insertOne({
      reviewId: review._id,
      productId: review.productId,
      buyerId: review.buyerId,
      buyerName: review.buyerName,
      rating: review.rating,
      comment: review.comment,
      verifiedPurchase: review.verifiedPurchase !== false,
      reviewCreatedAt: review.createdAt,
      moderationReason: reason,
      moderatedBy: req.user.id,
      moderatedByName: req.user.name,
      moderatedAt,
    });

    await refreshProductRating(review.productId);

    res.json({
      message: "Review removed",
      data: {
        id: review._id.toString(),
        reason,
        moderatedBy: req.user.id,
        moderatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
}
