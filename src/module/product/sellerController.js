import { randomUUID } from "node:crypto";
import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { idFilter } from "../../utils/idFilter.js";
import { toObjectId } from "../../utils/objectId.js";
import { escapeRegex } from "../../utils/text.js";
import { getPagination, pageResult } from "../../utils/pagination.js";
import { createUploadTarget, fileExists, removeFile } from "../../config/storage.js";
import { FILE_TYPES, MAX_FILE_SIZE, PRODUCT_STATUSES, REVIEW_FIELDS } from "./constants.js";
import { products, serializeProducts, productSlug } from "./model.js";
import { validateProduct, getExtension } from "./validation.js";

async function findActiveCategory(id) {
  const _id = toObjectId(id);
  if (!_id) return null;
  return getDB().collection("categories").findOne({ _id, isActive: true });
}

// POST /seller/products/upload-url   body: { fileName, fileSize }
export async function createUploadUrl(req, res, next) {
  try {
    const fileName = typeof req.body?.fileName === "string" ? req.body.fileName.trim() : "";
    const fileSize = Number(req.body?.fileSize);
    const extension = getExtension(fileName);

    if (!fileName || fileName.length > 150) {
      return res.status(400).json({ message: "A valid file name is required" });
    }
    if (!FILE_TYPES.includes(extension)) {
      return res.status(400).json({ message: `Allowed file types: ${FILE_TYPES.join(", ")}` });
    }
    if (!Number.isInteger(fileSize) || fileSize <= 0) {
      return res.status(400).json({ message: "File size is required" });
    }
    if (fileSize > MAX_FILE_SIZE) {
      return res.status(400).json({ message: "File must be 50 MB or smaller" });
    }

    // The key is namespaced by seller id so one seller can never use another's file
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "").slice(-100);
    const key = `${req.user.id}/${randomUUID()}-${safeName}`;

    const target = await createUploadTarget(key);
    res.json({ data: target });
  } catch (error) {
    next(error);
  }
}

// POST /seller/products
export async function createProduct(req, res, next) {
  try {
    const { error, value } = validateProduct(req.body ?? {});
    if (error) return res.status(400).json({ message: error });

    const category = await findActiveCategory(value.category);
    if (!category) {
      return res.status(400).json({ message: "Selected category is not available" });
    }

    if (!value.fileKey.startsWith(`${req.user.id}/`)) {
      return res.status(400).json({ message: "Invalid product file" });
    }
    if (!(await fileExists(value.fileKey))) {
      return res.status(400).json({ message: "Uploaded file was not found. Please upload it again" });
    }

    const seller = await getDB()
      .collection("user")
      .findOne(idFilter(req.user.id), { projection: { sellerApplication: 1 } });

    const _id = new ObjectId();
    const now = new Date();
    const doc = {
      _id,
      ...value,
      slug: productSlug(value.name, _id),
      discountPrice: value.discountPrice ?? null,
      category: category._id,
      sellerId: req.user.id,
      sellerName: seller?.sellerApplication?.storeName || req.user.name,
      status: "pending", // sellers can never approve their own products
      rejectionReason: null,
      totalSales: 0,
      ratingAverage: 0,
      ratingCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    const result = await products().insertOne(doc);
    const [data] = await serializeProducts([{ ...doc, _id: result.insertedId }]);

    res.status(201).json({ message: "Product submitted for approval", data });
  } catch (error) {
    next(error);
  }
}

// GET /seller/products?status=&search=&page=&limit=
export async function listMyProducts(req, res, next) {
  try {
    const pagination = getPagination(req.query);
    const { status, search } = req.query;

    const filter = { sellerId: req.user.id };
    if (PRODUCT_STATUSES.includes(status)) filter.status = status;
    if (typeof search === "string" && search.trim()) {
      filter.name = new RegExp(escapeRegex(search.trim().slice(0, 60)), "i");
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

// GET /seller/products/:id
export async function getMyProduct(req, res, next) {
  try {
    const _id = toObjectId(req.params.id);
    if (!_id) return res.status(404).json({ message: "Product not found" });

    // The sellerId in the filter is the ownership check
    const product = await products().findOne({ _id, sellerId: req.user.id });
    if (!product) return res.status(404).json({ message: "Product not found" });

    const [data] = await serializeProducts([product]);
    res.json({ data });
  } catch (error) {
    next(error);
  }
}

// PATCH /seller/products/:id
export async function updateProduct(req, res, next) {
  try {
    const _id = toObjectId(req.params.id);
    if (!_id) return res.status(404).json({ message: "Product not found" });

    const existing = await products().findOne({ _id, sellerId: req.user.id });
    if (!existing) return res.status(404).json({ message: "Product not found" });

    if (existing.status === "archived") {
      return res.status(409).json({ message: "Archived products cannot be edited" });
    }

    const { error, value } = validateProduct(req.body ?? {}, { partial: true, existing });
    if (error) return res.status(400).json({ message: error });
    if (Object.keys(value).length === 0) {
      return res.status(400).json({ message: "No valid fields to update" });
    }

    if (value.category !== undefined) {
      const category = await findActiveCategory(value.category);
      if (!category) {
        return res.status(400).json({ message: "Selected category is not available" });
      }
      value.category = category._id;
    }

    const replacingFile = value.fileKey !== undefined && value.fileKey !== existing.fileKey;
    if (replacingFile) {
      if (!value.fileKey.startsWith(`${req.user.id}/`)) {
        return res.status(400).json({ message: "Invalid product file" });
      }
      if (!(await fileExists(value.fileKey))) {
        return res.status(400).json({ message: "Uploaded file was not found. Please upload it again" });
      }
    }

    // Important edits (or any edit of a rejected product) go back to review
    const changed = (field) =>
      value[field] !== undefined &&
      JSON.stringify(value[field]) !== JSON.stringify(existing[field]);

    const updates = { ...value, updatedAt: new Date() };
    if (value.name !== undefined && (value.name !== existing.name || !existing.slug)) {
      updates.slug = productSlug(value.name, existing._id);
    }
    if (existing.status !== "pending" && (existing.status === "rejected" || REVIEW_FIELDS.some(changed))) {
      updates.status = "pending";
      updates.rejectionReason = null;
    }

    // status in the filter protects an admin decision made while the seller was editing
    const result = await products().updateOne(
      { _id, sellerId: req.user.id, status: existing.status },
      { $set: updates }
    );
    if (result.matchedCount === 0) {
      return res.status(409).json({ message: "Product status changed. Please reload and try again" });
    }

    if (replacingFile) await removeFile(existing.fileKey);

    const updated = await products().findOne({ _id });
    const [data] = await serializeProducts([updated]);
    res.json({
      message:
        updates.status === "pending" && existing.status !== "pending"
          ? "Product updated and sent for re-approval"
          : "Product updated",
      data,
    });
  } catch (error) {
    next(error);
  }
}

// DELETE /seller/products/:id
export async function deleteProduct(req, res, next) {
  try {
    const _id = toObjectId(req.params.id);
    if (!_id) return res.status(404).json({ message: "Product not found" });

    const existing = await products().findOne({ _id, sellerId: req.user.id });
    if (!existing) return res.status(404).json({ message: "Product not found" });

    // Products that were already sold must stay, buyers still need their downloads
    if (existing.totalSales > 0) {
      await products().updateOne(
        { _id, sellerId: req.user.id },
        { $set: { status: "archived", updatedAt: new Date() } }
      );
      return res.json({ message: "This product has sales, so it was archived instead of deleted" });
    }

    await products().deleteOne({ _id, sellerId: req.user.id });
    await removeFile(existing.fileKey);

    res.json({ message: "Product deleted" });
  } catch (error) {
    next(error);
  }
}
