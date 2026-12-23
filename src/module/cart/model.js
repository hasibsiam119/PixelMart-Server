import { getDB } from "../../config/db.js";

let indexesReady;

export function carts() {
  const collection = getDB().collection("carts");

  // One cart document per buyer
  if (!indexesReady) {
    indexesReady = collection
      .createIndexes([{ key: { buyerId: 1 }, name: "buyer_unique", unique: true }])
      .catch((error) => {
        indexesReady = undefined;
        console.error("Cart index error:", error.message);
      });
  }

  return collection;
}
