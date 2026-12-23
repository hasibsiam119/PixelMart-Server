import { categories } from "./model.js";
import { products } from "../product/model.js";
import { toObjectId } from "../../utils/objectId.js";
import { slugify } from "../../utils/text.js";

function toCategory(doc) {
  const { _id, ...rest } = doc;
  return { id: _id.toString(), ...rest };
}

// GET /categories  (public, active only)
export async function listActiveCategories(req, res, next) {
  try {
    const items = await categories()
      .find({ isActive: true }, { projection: { name: 1, slug: 1, description: 1 } })
      .sort({ name: 1 })
      .toArray();

    res.json({ data: items.map(toCategory) });
  } catch (error) {
    next(error);
  }
}

// GET /admin/categories  (all categories + product counts)
export async function listAllCategories(req, res, next) {
  try {
    const [items, counts] = await Promise.all([
      categories().find({}).sort({ name: 1 }).toArray(),
      products()
        .aggregate([{ $group: { _id: "$category", count: { $sum: 1 } } }])
        .toArray(),
    ]);

    const countMap = new Map(counts.map((c) => [String(c._id), c.count]));

    res.json({
      data: items.map((item) => ({
        ...toCategory(item),
        productCount: countMap.get(item._id.toString()) ?? 0,
      })),
    });
  } catch (error) {
    next(error);
  }
}

// POST /admin/categories
export async function createCategory(req, res, next) {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const description =
      typeof req.body?.description === "string" ? req.body.description.trim() : "";

    if (name.length < 2 || name.length > 40) {
      return res.status(400).json({ message: "Category name must be 2-40 characters" });
    }
    if (description.length > 200) {
      return res.status(400).json({ message: "Description must be at most 200 characters" });
    }

    const slug = slugify(name);
    if (!slug) {
      return res.status(400).json({ message: "Category name must contain letters or numbers (a-z, 0-9)" });
    }

    const now = new Date();
    const doc = { name, slug, description, isActive: true, createdAt: now, updatedAt: now };

    try {
      await categories().insertOne(doc);
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({ message: "A category with this name already exists" });
      }
      throw error;
    }

    res.status(201).json({ message: "Category created", data: toCategory(doc) });
  } catch (error) {
    next(error);
  }
}

// PATCH /admin/categories/:id   body: { name?, description?, isActive? }
export async function updateCategory(req, res, next) {
  try {
    const _id = toObjectId(req.params.id);
    if (!_id) return res.status(404).json({ message: "Category not found" });

    const body = req.body ?? {};
    const updates = {};

    if (body.name !== undefined) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (name.length < 2 || name.length > 40) {
        return res.status(400).json({ message: "Category name must be 2-40 characters" });
      }
      const slug = slugify(name);
      if (!slug) {
        return res.status(400).json({ message: "Category name must contain letters or numbers (a-z, 0-9)" });
      }
      updates.name = name;
      updates.slug = slug;
    }

    if (body.description !== undefined) {
      if (typeof body.description !== "string" || body.description.length > 200) {
        return res.status(400).json({ message: "Description must be at most 200 characters" });
      }
      updates.description = body.description.trim();
    }

    if (body.isActive !== undefined) {
      if (typeof body.isActive !== "boolean") {
        return res.status(400).json({ message: "isActive must be true or false" });
      }
      updates.isActive = body.isActive;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: "No valid fields to update" });
    }

    updates.updatedAt = new Date();

    try {
      const result = await categories().updateOne({ _id }, { $set: updates });
      if (result.matchedCount === 0) {
        return res.status(404).json({ message: "Category not found" });
      }
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({ message: "A category with this name already exists" });
      }
      throw error;
    }

    const updated = await categories().findOne({ _id });
    res.json({ message: "Category updated", data: toCategory(updated) });
  } catch (error) {
    next(error);
  }
}

// DELETE /admin/categories/:id
export async function deleteCategory(req, res, next) {
  try {
    const _id = toObjectId(req.params.id);
    if (!_id) return res.status(404).json({ message: "Category not found" });

    const used = await products().countDocuments({ category: _id });
    if (used > 0) {
      return res.status(409).json({
        message: "This category has products. Deactivate it instead of deleting it",
        code: "CATEGORY_IN_USE",
      });
    }

    const result = await categories().deleteOne({ _id });
    if (result.deletedCount === 0) {
      return res.status(404).json({ message: "Category not found" });
    }

    res.json({ message: "Category deleted" });
  } catch (error) {
    next(error);
  }
}
