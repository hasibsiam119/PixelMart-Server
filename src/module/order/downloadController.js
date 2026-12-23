import { createDownloadUrl } from "../../config/storage.js";
import { toObjectId } from "../../utils/objectId.js";
import { products } from "../product/model.js";
import { orders } from "./model.js";

// GET /downloads  (every product this buyer has paid for)
export async function listDownloads(req, res, next) {
  try {
    const data = await orders()
      .aggregate([
        { $match: { buyerId: req.user.id, paymentStatus: "paid" } },
        { $unwind: "$items" },
        { $sort: { paidAt: -1 } },
        {
          $project: {
            _id: 0,
            orderId: { $toString: "$_id" },
            productId: { $toString: "$items.productId" },
            name: "$items.name",
            thumbnail: "$items.thumbnail",
            fileType: "$items.fileType",
            purchasedAt: "$paidAt",
            lastDownloadedAt: "$items.lastDownloadedAt",
            downloadCount: "$items.downloadCount",
          },
        },
      ])
      .toArray();

    res.json({ data });
  } catch (error) {
    next(error);
  }
}

// GET /downloads/:productId  -> short-lived signed URL (only for paid orders)
export async function downloadProduct(req, res, next) {
  try {
    const productId = toObjectId(req.params.productId);
    if (!productId) return res.status(404).json({ message: "Product not found" });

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

    const product = await products().findOne(
      { _id: productId },
      { projection: { fileKey: 1, name: 1, fileType: 1 } }
    );
    if (!product?.fileKey) {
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

    res.json({ data: { url, expiresIn: 300, fileName } });
  } catch (error) {
    next(error);
  }
}
