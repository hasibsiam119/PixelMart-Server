import { getDB } from "../../config/db.js";

export const PAYMENT_STATUSES = ["pending", "paid", "failed", "cancelled"];
export const ORDER_STATUSES = ["pending", "completed", "cancelled"];

let indexesReady;

function ensureIndexes() {
  if (indexesReady) return;

  const db = getDB();

  indexesReady = Promise.all([
    db.collection("orders").createIndexes([
      { key: { buyerId: 1, createdAt: -1 }, name: "buyer_createdAt" },
      { key: { buyerId: 1, paymentStatus: 1, "items.productId": 1 }, name: "buyer_status_product" },
      { key: { "items.sellerId": 1, paymentStatus: 1, paidAt: -1 }, name: "seller_status_paidAt" },
      { key: { paymentStatus: 1, createdAt: -1 }, name: "status_createdAt" },
      { key: { buyerEmail: 1 }, name: "buyerEmail" },
    ]),
    db.collection("payments").createIndexes([
      // Unique: the same Stripe session can never create two payment records
      { key: { stripeSessionId: 1 }, name: "stripeSession_unique", unique: true },
      { key: { orderId: 1 }, name: "orderId" },
      { key: { transactionId: 1 }, name: "transactionId" },
    ]),
  ]).catch((error) => {
    indexesReady = undefined;
    console.error("Order index error:", error.message);
  });
}

export function orders() {
  ensureIndexes();
  return getDB().collection("orders");
}

export function payments() {
  ensureIndexes();
  return getDB().collection("payments");
}

// Convert an order document to an API object (the Stripe session id is admin-only)
export function toOrder(doc, { admin = false } = {}) {
  const { _id, stripeSessionId, ...rest } = doc;
  return {
    id: _id.toString(),
    ...rest,
    ...(admin ? { stripeSessionId } : {}),
    items: doc.items.map((item) => ({ ...item, productId: item.productId.toString() })),
  };
}
