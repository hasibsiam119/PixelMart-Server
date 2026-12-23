import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { toObjectId } from "../../utils/objectId.js";
import { slugify } from "../../utils/text.js";

let indexesReady;

export function products() {
  const collection = getDB().collection("products");

  // Indexes for the fields we filter, sort and join on most often
  if (!indexesReady) {
    indexesReady = collection
      .createIndexes([
        { key: { status: 1, createdAt: -1 }, name: "status_createdAt" },
        { key: { status: 1, category: 1 }, name: "status_category" },
        { key: { status: 1, category: 1, createdAt: -1 }, name: "status_category_createdAt" },
        { key: { status: 1, fileType: 1 }, name: "status_fileType" },
        { key: { status: 1, totalSales: -1 }, name: "status_totalSales" },
        { key: { status: 1, price: 1 }, name: "status_price" },
        { key: { status: 1, ratingAverage: -1 }, name: "status_rating" },
        { key: { slug: 1 }, name: "slug_unique", unique: true, sparse: true },
        { key: { sellerId: 1, createdAt: -1 }, name: "seller_createdAt" },
        { key: { tags: 1 }, name: "tags" },
        {
          key: { name: "text", shortDescription: "text", fullDescription: "text", tags: "text" },
          name: "product_text",
          weights: { name: 10, tags: 5, shortDescription: 3, fullDescription: 1 },
        },
      ])
      .catch((error) => {
        indexesReady = undefined;
        console.error("Product index error:", error.message);
      });
  }

  return collection;
}

// Public URL slug: readable name + a short id suffix so two products can share a name
export function productSlug(name, id) {
  const base = slugify(name) || "product";
  return `${base}-${String(id).slice(-6)}`;
}

// Approved product by MongoDB id or public slug
export async function findApprovedProduct(idOrSlug) {
  if (typeof idOrSlug !== "string" || !idOrSlug) return null;

  const _id = toObjectId(idOrSlug);
  if (_id) {
    const product = await products().findOne({ _id, status: "approved" });
    if (product) return product;
  }

  const bySlug = await products().findOne({ slug: idOrSlug, status: "approved" });
  if (bySlug) return bySlug;

  // Products created before slugs were stored: find by their generated slug
  if (idOrSlug.length <= 120) {
    const legacy = await products()
      .find({ status: "approved", slug: { $exists: false } }, { projection: { _id: 1, name: 1 } })
      .toArray();
    const match = legacy.find(
      (doc) => productSlug(doc.name, doc._id) === idOrSlug || slugify(doc.name) === idOrSlug
    );
    if (match) return products().findOne({ _id: match._id });
  }

  return null;
}

// Convert DB documents to API objects: adds id + categoryName, hides the private fileKey
export async function serializeProducts(items) {
  const categoryIds = [
    ...new Set(items.map((item) => String(item.category)).filter((id) => ObjectId.isValid(id))),
  ].map((id) => new ObjectId(id));

  const found = categoryIds.length
    ? await getDB()
        .collection("categories")
        .find({ _id: { $in: categoryIds } }, { projection: { name: 1 } })
        .toArray()
    : [];

  const names = new Map(found.map((c) => [c._id.toString(), c.name]));

  return items.map((item) => {
    const { _id, fileKey, ...rest } = item;
    return {
      id: _id.toString(),
      ...rest,
      category: String(item.category),
      categoryName: names.get(String(item.category)) ?? "Unknown",
      hasFile: Boolean(fileKey),
    };
  });
}
