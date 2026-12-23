import { toObjectId } from "../../utils/objectId.js";
import { getPagination, pageResult } from "../../utils/pagination.js";
import { reviews } from "../review/model.js";

// GET /seller/reviews?productId=&rating=&page=&limit=
export async function listSellerReviews(req, res, next) {
  try {
    const pagination = getPagination(req.query);
    const match = { verifiedPurchase: { $ne: false } };

    if (req.query.productId !== undefined && req.query.productId !== "") {
      const productId = toObjectId(req.query.productId);
      if (!productId) return res.status(400).json({ message: "Invalid product id" });
      match.productId = productId;
    }

    if (req.query.rating !== undefined && req.query.rating !== "") {
      const rating = Number(req.query.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return res.status(400).json({ message: "Rating must be between 1 and 5" });
      }
      match.rating = rating;
    }

    const [result = { items: [], total: [] }] = await reviews()
      .aggregate([
        { $match: match },
        {
          $lookup: {
            from: "products",
            localField: "productId",
            foreignField: "_id",
            as: "product",
          },
        },
        { $match: { "product.sellerId": req.user.id } },
        {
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
        },
      ])
      .toArray();

    const total = result.total[0]?.count ?? 0;
    res.json(pageResult(result.items, total, pagination));
  } catch (error) {
    next(error);
  }
}
