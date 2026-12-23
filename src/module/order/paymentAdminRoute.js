import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { listPayments, getPayment } from "./adminController.js";

const router = Router();

router.use(verifyToken, verifyAdmin);

router.get("/", listPayments);
router.get("/:id", getPayment);

export default router;
