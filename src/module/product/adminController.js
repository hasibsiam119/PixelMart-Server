import { toObjectId } from "../../utils/objectId.js";
import { escapeRegex } from "../../utils/text.js";
import { getPagination, pageResult } from "../../utils/pagination.js";
import { removeFile } from "../../config/storage.js";
import { PRODUCT_STATUSES } from "./constants.js";
import { products, serializeProducts } from "./model.js";

// GET /admin/products?status=&search=&page=&limit=
export async function listProducts(req, res, next) {
  try {
    const pagination = getPagination(req.query);
    const { status, search } = req.query;

    const filter = {};
    if (PRODUCT_STATUSES.includes(status)) filter.status = status;
    if (typeof search === "string" && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim().slice(0, 60)), "i");
      filter.$or = [{ name: regex }, { sellerName: regex }];
    }

    const [items, total] = await Promise.all([
      products()
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .toArray(),
      products().countDocuments(filter),
    ]);

    res.json(pageResult(await serializeProducts(items), total, pagination));
  } catch (error) {
    next(error);
  }
}

// GET /admin/products/:id
export async function getProduct(req, res, next) {
  try {
    const _id = toObjectId(req.params.id);
    if (!_id) return res.status(404).json({ message: "Product not found" });

    const product = await products().findOne({ _id });
    if (!product) return res.status(404).json({ message: "Product not found" });

    const [data] = await serializeProducts([product]);
    res.json({ data });
  } catch (error) {
    next(error);
  }
}

// Shared helper: change the status only when the product is in an allowed current status
async function changeStatus(req, res, next, { from, set, message }) {
  try {
    const _id = toObjectId(req.params.id);
    if (!_id) return res.status(404).json({ message: "Product not found" });

    const result = await products().updateOne(
      { _id, status: { $in: from } },
      {
        $set: {
          ...set,
          reviewedBy: req.user.id,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        },
      }
    );

    if (result.matchedCount === 0) {
      return res.status(409).json({
        message: "Product not found or its status cannot be changed this way",
        code: "INVALID_STATUS",
      });
    }

    const updated = await products().findOne({ _id });
    const [data] = await serializeProducts([updated]);
    res.json({ message, data });
  } catch (error) {
    next(error);
  }
}

// PATCH /admin/products/:id/approve
export function approveProduct(req, res, next) {
  return changeStatus(req, res, next, {
    from: ["pending"],
    set: { status: "approved", rejectionReason: null },
    message: "Product approved",
  });
}

// PATCH /admin/products/:id/reject   body: { reason }
export function rejectProduct(req, res, next) {
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";

  if (reason.length < 5 || reason.length > 300) {
    return res.status(400).json({ message: "Rejection reason must be 5-300 characters" });
  }

  return changeStatus(req, res, next, {
    from: ["pending", "approved"],
    set: { status: "rejected", rejectionReason: reason },
    message: "Product rejected",
  });
}

// PATCH /admin/products/:id/archive
export function archiveProduct(req, res, next) {
  return changeStatus(req, res, next, {
    from: ["pending", "approved", "rejected"],
    set: { status: "archived" },
    message: "Product archived",
  });
}

// DELETE /admin/products/:id
export async function deleteProduct(req, res, next) {
  try {
    const _id = toObjectId(req.params.id);
    if (!_id) return res.status(404).json({ message: "Product not found" });

    const product = await products().findOne({ _id });
    if (!product) return res.status(404).json({ message: "Product not found" });

    if (product.totalSales > 0) {
      return res.status(409).json({
        message: "This product has sales. Archive it instead of deleting it",
        code: "PRODUCT_HAS_SALES",
      });
    }

    await products().deleteOne({ _id });
    await removeFile(product.fileKey);

    res.json({ message: "Product deleted" });
  } catch (error) {
    next(error);
  }
}
