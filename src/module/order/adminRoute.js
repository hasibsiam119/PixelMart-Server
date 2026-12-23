import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { listOrders, getOrder } from "./adminController.js";

const router = Router();

// Admins can only view orders. There is no endpoint to mark an order as paid.
router.use(verifyToken, verifyAdmin);

router.get("/", listOrders);
router.get("/:id", getOrder);

export default router;
