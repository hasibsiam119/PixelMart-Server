import { createDownloadUrl } from "../../config/storage.js";
import { toObjectId } from "../../utils/objectId.js";
import { getPagination, pageResult } from "../../utils/pagination.js";
import { products } from "../product/model.js";
import { orders } from "../order/model.js";

// GET /downloads  (purchased products from paid orders that still have a file)
export async function listDownloads(req, res, next) {
  try {
    const pagination = getPagination(req.query);

    const [result = { items: [], total: [] }] = await orders()
      .aggregate([
        { $match: { buyerId: req.user.id, paymentStatus: "paid" } },
        { $unwind: "$items" },
        { $sort: { paidAt: -1, _id: 1 } },
        {
          $lookup: {
            from: "products",
            localField: "items.productId",
            foreignField: "_id",
            as: "product",
          },
        },
        { $match: { "product.0.fileKey": { $exists: true, $type: "string", $ne: "" } } },
        {
          $facet: {
            items: [
              { $skip: pagination.skip },
              { $limit: pagination.limit },
              {
                $project: {
                  _id: 0,
                  orderId: { $toString: "$_id" },
                  productId: { $toString: "$items.productId" },
                  name: { $ifNull: [{ $arrayElemAt: ["$product.name", 0] }, "$items.name"] },
                  thumbnail: {
                    $ifNull: [{ $arrayElemAt: ["$product.thumbnail", 0] }, "$items.thumbnail"],
                  },
                  fileType: {
                    $ifNull: [{ $arrayElemAt: ["$product.fileType", 0] }, "$items.fileType"],
                  },
                  fileSize: { $arrayElemAt: ["$product.fileSize", 0] },
                  purchasedAt: "$paidAt",
                  lastDownloadedAt: "$items.lastDownloadedAt",
                  downloadCount: "$items.downloadCount",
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

// POST /downloads/:productId  -> short-lived signed URL (only for paid orders)
export async function downloadProduct(req, res, next) {
  try {
    const productId = toObjectId(req.params.productId);
    if (!productId) return res.status(404).json({ message: "Product not found" });

    const product = await products().findOne(
      { _id: productId },
      { projection: { fileKey: 1, name: 1, fileType: 1, fileSize: 1 } }
    );
    if (!product) return res.status(404).json({ message: "Product not found" });

    // The paid order of this buyer is the proof of purchase
    const order = await orders().findOne(
      { buyerId: req.user.id, paymentStatus: "paid", "items.productId": productId },
      { projection: { _id: 1 } }
    );
    if (!order) {
      return res.status(403).json({
        message: "You need to purchase this product before downloading it",
        code: "NOT_PURCHASED",
      });
    }

    if (typeof product.fileKey !== "string" || !product.fileKey) {
      return res.status(404).json({ message: "Product file not found" });
    }

    const safeName = product.name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
    const fileName = `${safeName}.${product.fileType}`;
    const url = await createDownloadUrl(product.fileKey, 300, fileName);

    // Remember the download for "recently accessed downloads"
    await orders().updateOne(
      { _id: order._id, "items.productId": productId },
      { $set: { "items.$.lastDownloadedAt": new Date() }, $inc: { "items.$.downloadCount": 1 } }
    );

    res.json({
      data: {
        url,
        expiresIn: 300,
        fileName,
        productId: product._id.toString(),
        fileType: product.fileType,
        fileSize: product.fileSize ?? null,
      },
    });
  } catch (error) {
    next(error);
  }
}
