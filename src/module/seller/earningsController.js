import { orders } from "../order/model.js";
import { getPagination, pageResult } from "../../utils/pagination.js";
import { parseDateRange, sellerSaleStages } from "./salesController.js";

const EMPTY_SUMMARY = {
  totalGrossSales: 0,
  totalCommission: 0,
  totalNetEarnings: 0,
  totalSales: 0,
  totalItems: 0,
};

// GET /seller/earnings?from=&to=&page=&limit=
export async function getSellerEarnings(req, res, next) {
  try {
    const range = parseDateRange(req.query);
    if (range.error) return res.status(400).json({ message: range.error });

    const pagination = getPagination(req.query);
    const [result = { summary: [], history: [], total: [] }] = await orders()
      .aggregate([
        ...sellerSaleStages(req.user.id, range.filter),
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  totalGrossSales: { $sum: "$grossSale" },
                  totalCommission: { $sum: "$commission" },
                  totalNetEarnings: { $sum: "$netEarnings" },
                  totalSales: { $sum: 1 },
                  totalItems: { $sum: "$quantity" },
                },
              },
              {
                $project: {
                  _id: 0,
                  totalGrossSales: { $round: ["$totalGrossSales", 2] },
                  totalCommission: { $round: ["$totalCommission", 2] },
                  totalNetEarnings: { $round: ["$totalNetEarnings", 2] },
                  totalSales: 1,
                  totalItems: 1,
                },
              },
            ],
            history: [
              { $sort: { purchasedAt: -1, orderId: 1, productId: 1 } },
              { $skip: pagination.skip },
              { $limit: pagination.limit },
            ],
            total: [{ $count: "count" }],
          },
        },
      ])
      .toArray();

    const total = result.total[0]?.count ?? 0;
    const summary = result.summary[0] ?? EMPTY_SUMMARY;

    res.json({
      ...pageResult(result.history, total, pagination),
      summary,
    });
  } catch (error) {
    next(error);
  }
}
