import { toObjectId } from "../../utils/objectId.js";
import { escapeRegex } from "../../utils/text.js";
import { getPagination, pageResult } from "../../utils/pagination.js";
import { orders, payments, toOrder, PAYMENT_STATUSES } from "./model.js";

// GET /admin/orders?search=&status=&page=&limit=   (search: order id or buyer email)
export async function listOrders(req, res, next) {
  try {
    const pagination = getPagination(req.query);
    const { status, search } = req.query;

    const filter = {};
    if (PAYMENT_STATUSES.includes(status)) filter.paymentStatus = status;

    if (typeof search === "string" && search.trim()) {
      const term = search.trim().slice(0, 80);
      const orderId = toObjectId(term);
      const emailRegex = new RegExp(escapeRegex(term), "i");
      filter.$or = orderId
        ? [{ _id: orderId }, { buyerEmail: emailRegex }]
        : [{ buyerEmail: emailRegex }];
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

    res.json(pageResult(items.map((order) => toOrder(order, { admin: true })), total, pagination));
  } catch (error) {
    next(error);
  }
}

// GET /admin/orders/:id
export async function getOrder(req, res, next) {
  try {
    const _id = toObjectId(req.params.id);
    if (!_id) return res.status(404).json({ message: "Order not found" });

    const order = await orders().findOne({ _id });
    if (!order) return res.status(404).json({ message: "Order not found" });

    const payment = await payments().findOne({ orderId: _id }, { projection: { _id: 0, buyerId: 0 } });

    res.json({ data: { ...toOrder(order, { admin: true }), payment: payment ?? null } });
  } catch (error) {
    next(error);
  }
}

// GET /admin/payments?search=&status=&page=&limit=   (search: transaction id or order id)
export async function listPayments(req, res, next) {
  try {
    const pagination = getPagination(req.query);
    const { status, search } = req.query;

    const filter = {};
    if (["succeeded", "failed"].includes(status)) filter.status = status;

    if (typeof search === "string" && search.trim()) {
      const term = search.trim().slice(0, 80);
      const orderId = toObjectId(term);
      const clauses = [{ transactionId: new RegExp(escapeRegex(term), "i") }];
      if (orderId) clauses.push({ orderId });
      filter.$or = clauses;
    }

    const [items, total] = await Promise.all([
      payments()
        .find(filter)
        .sort({ validatedAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .toArray(),
      payments().countDocuments(filter),
    ]);

    const data = items.map(({ _id, orderId, buyerId, ...rest }) => ({
      id: _id.toString(),
      orderId: orderId.toString(),
      ...rest,
    }));

    res.json(pageResult(data, total, pagination));
  } catch (error) {
    next(error);
  }
}
