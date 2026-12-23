import { toObjectId } from "../../utils/objectId.js";
import { products } from "../product/model.js";
import { orders } from "../order/model.js";
import { priceProducts } from "../order/pricing.js";
import { checkout } from "../order/controller.js";
import { carts } from "./model.js";

// Cart totals are always calculated from the database, never from the client
async function buildCartSummary(buyerId) {
  const cart = await carts().findOne({ buyerId }, { projection: { items: 1 } });
  const ids = cart?.items ?? [];

  if (ids.length === 0) {
    return { items: [], subtotal: 0, discount: 0, total: 0, currency: "usd" };
  }

  const found = await products()
    .find({ _id: { $in: ids }, status: "approved", sellerId: { $ne: buyerId } })
    .toArray();

  const byId = new Map(found.map((product) => [product._id.toString(), product]));
  const ordered = ids.map((id) => byId.get(id.toString())).filter(Boolean);
  const priced = priceProducts(ordered);

  return {
    items: priced.items.map((item) => ({
      productId: item.productId.toString(),
      name: item.name,
      thumbnail: item.thumbnail,
      fileType: item.fileType,
      sellerId: item.sellerId,
      sellerName: item.sellerName,
      originalPrice: item.originalPrice,
      price: item.price,
    })),
    subtotal: priced.subtotal,
    discount: priced.discount,
    total: priced.total,
    currency: "usd",
  };
}

// GET /cart
export async function getCart(req, res, next) {
  try {
    res.json({ data: await buildCartSummary(req.user.id) });
  } catch (error) {
    next(error);
  }
}

// POST /cart   body: { productId }
export async function addToCart(req, res, next) {
  try {
    const productId = toObjectId(req.body?.productId);
    if (!productId) {
      return res.status(400).json({ message: "A valid product id is required" });
    }

    const product = await products().findOne(
      { _id: productId, status: "approved" },
      { projection: { _id: 1, sellerId: 1 } }
    );
    if (!product) {
      return res.status(404).json({ message: "Product not found or not available" });
    }
    if (product.sellerId === req.user.id) {
      return res.status(409).json({ message: "You cannot add your own product to the cart" });
    }

    const alreadyOwned = await orders().findOne(
      { buyerId: req.user.id, paymentStatus: "paid", "items.productId": productId },
      { projection: { _id: 1 } }
    );
    if (alreadyOwned) {
      return res.status(409).json({ message: "You already own this product" });
    }

    const now = new Date();
    const update = {
      $addToSet: { items: productId },
      $set: { updatedAt: now },
      $setOnInsert: { createdAt: now },
    };

    let result;
    try {
      result = await carts().updateOne({ buyerId: req.user.id }, update, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
      // Two first-time adds raced; the cart now exists so retry the same update
      result = await carts().updateOne({ buyerId: req.user.id }, update);
    }

    if (result.matchedCount === 1 && result.modifiedCount === 0) {
      return res.status(409).json({ message: "Product is already in your cart" });
    }

    res.status(201).json({
      message: "Product added to cart",
      data: await buildCartSummary(req.user.id),
    });
  } catch (error) {
    next(error);
  }
}

// DELETE /cart/:productId
export async function removeFromCart(req, res, next) {
  try {
    const productId = toObjectId(req.params.productId);
    if (!productId) {
      return res.status(404).json({ message: "Product is not in your cart" });
    }

    const result = await carts().updateOne(
      { buyerId: req.user.id },
      { $pull: { items: productId }, $set: { updatedAt: new Date() } }
    );
    if (result.matchedCount === 0 || result.modifiedCount === 0) {
      return res.status(404).json({ message: "Product is not in your cart" });
    }

    res.json({
      message: "Product removed from cart",
      data: await buildCartSummary(req.user.id),
    });
  } catch (error) {
    next(error);
  }
}

// POST /cart/checkout  (reuses the existing Stripe checkout with the saved cart items)
export async function checkoutCart(req, res, next) {
  try {
    const cart = await carts().findOne(
      { buyerId: req.user.id },
      { projection: { items: 1 } }
    );
    const productIds = (cart?.items ?? []).map((id) => id.toString());

    if (productIds.length === 0) {
      return res.status(400).json({ message: "Your cart is empty" });
    }

    req.body = { productIds };
    return checkout(req, res, next);
  } catch (error) {
    next(error);
  }
}
