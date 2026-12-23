import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyBuyer } from "../../middleware/verifyBuyer.js";
import {
  previewOrder,
  checkout,
  listMyOrders,
  getMyOrder,
  cancelOrder,
} from "./controller.js";

const router = Router();

router.use(verifyToken, verifyBuyer);

router.post("/preview", previewOrder);
router.post("/checkout", checkout);
router.get("/my", listMyOrders);
router.get("/:id", getMyOrder);
router.post("/:id/cancel", cancelOrder);

export default router;
