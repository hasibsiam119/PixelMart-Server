import { getStripe } from "../../config/stripe.js";
import { toObjectId } from "../../utils/objectId.js";
import { isHttpUrl } from "../../utils/text.js";
import { getPagination, pageResult } from "../../utils/pagination.js";
import { orders, payments, toOrder, PAYMENT_STATUSES } from "./model.js";
import { buildOrderItems } from "./pricing.js";

function clientUrl() {
  return (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/+$/, "");
}

// POST /orders/preview   body: { productIds }  (order summary, nothing is saved)
export async function previewOrder(req, res, next) {
  try {
    const built = await buildOrderItems(req.body?.productIds, req.user.id);
    if (built.error) return res.status(built.status).json({ message: built.error });

    res.json({
      data: {
        items: built.items.map((item) => ({
          productId: item.productId.toString(),
          name: item.name,
          thumbnail: item.thumbnail,
          fileType: item.fileType,
          sellerName: item.sellerName,
          originalPrice: item.originalPrice,
          price: item.price,
        })),
        subtotal: built.subtotal,
        discount: built.discount,
        total: built.total,
        currency: "usd",
      },
    });
  } catch (error) {
    next(error);
  }
}

// POST /orders/checkout   body: { productIds }  -> { orderId, url }
export async function checkout(req, res, next) {
  try {
    const built = await buildOrderItems(req.body?.productIds, req.user.id);
    if (built.error) return res.status(built.status).json({ message: built.error });

    const now = new Date();
    const order = {
      buyerId: req.user.id,
      buyerName: req.user.name,
      buyerEmail: req.user.email,
      items: built.items,
      subtotal: built.subtotal,
      discount: built.discount,
      total: built.total,
      currency: "usd",
      paymentStatus: "pending",
      orderStatus: "pending",
      stripeSessionId: null,
      createdAt: now,
      updatedAt: now,
      paidAt: null,
    };

    const { insertedId } = await orders().insertOne(order);
    const orderId = insertedId.toString();

    try {
      const session = await getStripe().checkout.sessions.create({
        mode: "payment",
        integration_identifier: "ph0011",
        customer_email: req.user.email,
        client_reference_id: orderId,
        metadata: { orderId, buyerId: req.user.id },
        line_items: built.items.map((item) => ({
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(item.price * 100),
            product_data: {
              name: item.name,
              ...(isHttpUrl(item.thumbnail) ? { images: [item.thumbnail] } : {}),
            },
          },
        })),
        success_url: `${clientUrl()}/payment/success?session_id={CHECKOUT_SESSION_ID}&order_id=${orderId}`,
        cancel_url: `${clientUrl()}/payment/cancelled?order_id=${orderId}`,
      });

      await orders().updateOne({ _id: insertedId }, { $set: { stripeSessionId: session.id } });

      res.status(201).json({ data: { orderId, url: session.url } });
    } catch (stripeError) {
      // Stripe failed: do not leave a pending order behind
      await orders().updateOne(
        { _id: insertedId },
        { $set: { paymentStatus: "failed", orderStatus: "cancelled", updatedAt: new Date() } }
      );
      throw stripeError;
    }
  } catch (error) {
    next(error);
  }
}

// GET /orders/my?status=&page=&limit=
export async function listMyOrders(req, res, next) {
  try {
    const pagination = getPagination(req.query);
    const filter = { buyerId: req.user.id };
    if (PAYMENT_STATUSES.includes(req.query.status)) {
      filter.paymentStatus = req.query.status;
    }

    const [items, total] = await Promise.all([
      orders()
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .toArray(),
      orders().countDocuments(filter),
    ]);

    res.json(pageResult(items.map((order) => toOrder(order)), total, pagination));
  } catch (error) {
    next(error);
  }
}

// GET /orders/:id  (the payment success page polls this until paymentStatus is "paid")
export async function getMyOrder(req, res, next) {
  try {
    const _id = toObjectId(req.params.id);
    if (!_id) return res.status(404).json({ message: "Order not found" });

    // buyerId in the filter is the ownership check
    const order = await orders().findOne({ _id, buyerId: req.user.id });
    if (!order) return res.status(404).json({ message: "Order not found" });

    const payment = await payments().findOne(
      { orderId: _id },
      {
        projection: {
          _id: 0,
          transactionId: 1,
          gateway: 1,
          amount: 1,
          currency: 1,
          status: 1,
          validatedAt: 1,
        },
      }
    );

    res.json({ data: { ...toOrder(order), payment: payment ?? null } });
  } catch (error) {
    next(error);
  }
}

// POST /orders/:id/cancel  (only a pending order can be cancelled)
export async function cancelOrder(req, res, next) {
  try {
    const _id = toObjectId(req.params.id);
    if (!_id) return res.status(404).json({ message: "Order not found" });

    const result = await orders().updateOne(
      { _id, buyerId: req.user.id, paymentStatus: "pending" },
      { $set: { paymentStatus: "cancelled", orderStatus: "cancelled", updatedAt: new Date() } }
    );

    if (result.matchedCount === 0) {
      return res.status(409).json({ message: "Only a pending order can be cancelled" });
    }

    res.json({ message: "Order cancelled" });
  } catch (error) {
    next(error);
  }
}
