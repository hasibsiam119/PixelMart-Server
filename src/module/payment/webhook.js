import { getStripe } from "../../config/stripe.js";
import { toObjectId } from "../../utils/objectId.js";
import { orders, payments } from "../order/model.js";
import { products } from "../product/model.js";

// Marks an order as paid. It is safe to run more than once for the same Stripe session.
export async function fulfillOrder(session) {
  const orderId = toObjectId(session.metadata?.orderId);
  if (!orderId) return;

  const order = await orders().findOne({ _id: orderId });
  if (!order || order.paymentStatus === "paid") return;

  // The amount Stripe charged must match our own total (cents)
  if (session.amount_total !== Math.round(order.total * 100) || session.currency !== order.currency) {
    console.error(`Stripe amount mismatch for order ${orderId}`);
    return;
  }

  const now = new Date();
  const transactionId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : (session.payment_intent?.id ?? null);

  // 1) Payment record. The unique index on stripeSessionId blocks duplicates.
  try {
    await payments().insertOne({
      orderId,
      buyerId: order.buyerId,
      buyerName: order.buyerName,
      buyerEmail: order.buyerEmail,
      gateway: "stripe",
      transactionId,
      stripeSessionId: session.id,
      amount: order.total,
      currency: order.currency,
      status: "succeeded",
      validatedAt: now,
      createdAt: now,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }

  // 2) Flip the order to paid exactly once
  const result = await orders().updateOne(
    { _id: orderId, paymentStatus: { $ne: "paid" } },
    {
      $set: {
        paymentStatus: "paid",
        orderStatus: "completed",
        stripeSessionId: session.id,
        paidAt: now,
        updatedAt: now,
      },
    }
  );
  if (result.modifiedCount === 0) return; // another webhook call already did it

  // 3) Count the sales. A failure here must not make Stripe retry the whole event.
  try {
    await products().bulkWrite(
      order.items.map((item) => ({
        updateOne: { filter: { _id: item.productId }, update: { $inc: { totalSales: 1 } } },
      }))
    );
  } catch (error) {
    console.error(`Could not update totalSales for order ${orderId}:`, error.message);
  }
}

async function cancelPendingOrder(session) {
  const orderId = toObjectId(session.metadata?.orderId);
  if (!orderId) return;

  await orders().updateOne(
    { _id: orderId, paymentStatus: "pending" },
    { $set: { paymentStatus: "cancelled", orderStatus: "cancelled", updatedAt: new Date() } }
  );
}

// POST /webhooks/stripe  (raw body, signature verified)
export async function stripeWebhook(req, res) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers["stripe-signature"];

  if (!secret || !signature) {
    return res.status(400).json({ message: "Webhook is not configured" });
  }

  let event;
  try {
    event = getStripe().webhooks.constructEvent(req.body, signature, secret);
  } catch (error) {
    console.error("Invalid Stripe signature:", error.message);
    return res.status(400).json({ message: "Invalid signature" });
  }

  try {
    const session = event.data.object;

    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      if (session.payment_status === "paid") await fulfillOrder(session);
    } else if (event.type === "checkout.session.expired") {
      await cancelPendingOrder(session);
    }

    res.json({ received: true });
  } catch (error) {
    console.error("Webhook processing failed:", error);
    // A 500 makes Stripe retry the event later
    res.status(500).json({ message: "Webhook processing failed" });
  }
}
