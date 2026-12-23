import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";

let indexesReady;

export function products() {
  const collection = getDB().collection("products");

  // Indexes for the fields we filter, sort and join on most often
  if (!indexesReady) {
    indexesReady = collection
      .createIndexes([
        { key: { status: 1, createdAt: -1 }, name: "status_createdAt" },
        { key: { status: 1, category: 1 }, name: "status_category" },
        { key: { status: 1, totalSales: -1 }, name: "status_totalSales" },
        { key: { status: 1, price: 1 }, name: "status_price" },
        { key: { status: 1, ratingAverage: -1 }, name: "status_rating" },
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
