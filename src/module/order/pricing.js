import { toObjectId } from "../../utils/objectId.js";
import { products } from "../product/model.js";
import { orders } from "./model.js";

export const COMMISSION_RATE = 0.1; // the platform keeps 10%, the seller gets 90%

// All money math is done in cents to avoid floating point mistakes
const toCents = (amount) => Math.round(amount * 100);
const toDollars = (cents) => cents / 100;

// Prices a list of product documents (already validated and in display order)
export function priceProducts(found) {
  let subtotalCents = 0;
  let totalCents = 0;

  const items = found.map((product) => {
    const originalCents = toCents(product.price);
    const priceCents = toCents(product.discountPrice ?? product.price);
    const commissionCents = Math.round(priceCents * COMMISSION_RATE);

    subtotalCents += originalCents;
    totalCents += priceCents;

    return {
      productId: product._id,
      name: product.name,
      thumbnail: product.thumbnail,
      fileType: product.fileType,
      sellerId: product.sellerId,
      sellerName: product.sellerName,
      originalPrice: toDollars(originalCents),
      price: toDollars(priceCents),
      commission: toDollars(commissionCents),
      sellerEarning: toDollars(priceCents - commissionCents),
      downloadCount: 0,
      lastDownloadedAt: null,
    };
  });

  return {
    items,
    subtotal: toDollars(subtotalCents),
    discount: toDollars(subtotalCents - totalCents),
    total: toDollars(totalCents),
    totalCents,
  };
}

// Builds the order lines from the database. The client only sends product ids.
export async function buildOrderItems(rawIds, buyerId) {
  if (
    !Array.isArray(rawIds) ||
    rawIds.length === 0 ||
    rawIds.length > 20 ||
    !rawIds.every((id) => typeof id === "string")
  ) {
    return { status: 400, error: "Select 1-20 products" };
  }

  const uniqueIds = [...new Set(rawIds)];
  const objectIds = uniqueIds.map(toObjectId);
  if (objectIds.some((id) => !id)) {
    return { status: 400, error: "Invalid product id" };
  }

  const found = await products()
    .find({ _id: { $in: objectIds }, status: "approved" })
    .toArray();

  if (found.length !== objectIds.length) {
    return { status: 400, error: "Some products are no longer available" };
  }

  if (found.some((product) => product.sellerId === buyerId)) {
    return { status: 409, error: "You cannot buy your own product" };
  }

  // A product can only be bought once per buyer
  const paidOrders = await orders()
    .find(
      { buyerId, paymentStatus: "paid", "items.productId": { $in: objectIds } },
      { projection: { items: 1 } }
    )
    .toArray();

  const ownedIds = new Set(
    paidOrders.flatMap((order) => order.items.map((item) => item.productId.toString()))
  );
  const alreadyOwned = found.filter((product) => ownedIds.has(product._id.toString()));
  if (alreadyOwned.length > 0) {
    return {
      status: 409,
      error: `You already own: ${alreadyOwned.map((product) => product.name).join(", ")}`,
    };
  }

  // Keep the same order as the cart
  const position = new Map(uniqueIds.map((id, index) => [id, index]));
  found.sort((a, b) => position.get(a._id.toString()) - position.get(b._id.toString()));

  const priced = priceProducts(found);

  // Stripe cannot charge less than 50 cents
  if (priced.totalCents < 50) {
    return { status: 400, error: "The minimum order total is $0.50" };
  }

  return {
    items: priced.items,
    subtotal: priced.subtotal,
    discount: priced.discount,
    total: priced.total,
  };
}
