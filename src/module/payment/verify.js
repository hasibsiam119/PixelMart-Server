import { getStripe } from "../../config/stripe.js";
import { toObjectId } from "../../utils/objectId.js";
import { orders } from "../order/model.js";
import { fulfillOrder } from "./webhook.js";

// POST /orders/verify   body: { sessionId }
// The success page sends the Stripe session id. We ask Stripe directly, so the client cannot fake a payment.
export async function verifyCheckout(req, res, next) {
  try {
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId : "";
    if (!sessionId.startsWith("cs_")) {
      return res.status(400).json({ message: "A valid session id is required" });
    }

    const session = await getStripe().checkout.sessions.retrieve(sessionId);

    // The session must belong to an order of the logged-in buyer
    const orderId = toObjectId(session.metadata?.orderId);
    const order = orderId
      ? await orders().findOne({ _id: orderId, buyerId: req.user.id })
      : null;

    if (!order || order.stripeSessionId !== session.id) {
      return res.status(404).json({ message: "Order not found" });
    }

    // Safe to run many times: the order is marked paid only once
    if (session.payment_status === "paid") {
      await fulfillOrder(session);
    }

    const updated = await orders().findOne(
      { _id: orderId },
      { projection: { paymentStatus: 1, orderStatus: 1 } }
    );

    res.json({
      data: {
        orderId: orderId.toString(),
        paymentStatus: updated.paymentStatus,
        orderStatus: updated.orderStatus,
        stripePaymentStatus: session.payment_status,
      },
    });
  } catch (error) {
    next(error);
  }
}
