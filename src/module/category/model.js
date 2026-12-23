import { getDB } from "../../config/db.js";

let indexesReady;

export function categories() {
  const collection = getDB().collection("categories");

  // Create the index once per server instance
  if (!indexesReady) {
    indexesReady = collection
      .createIndex({ slug: 1 }, { unique: true, name: "slug_unique" })
      .catch((error) => {
        indexesReady = undefined;
        console.error("Category index error:", error.message);
      });
  }

  return collection;
}
