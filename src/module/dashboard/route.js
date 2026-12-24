import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyBuyer } from "../../middleware/verifyBuyer.js";
import { verifySeller } from "../../middleware/verifySeller.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import {
  getBuyerDashboard,
  getSellerDashboard,
  getAdminDashboard,
} from "./controller.js";

const router = Router();

router.get("/buyer", verifyToken, verifyBuyer, getBuyerDashboard);
router.get("/seller", verifyToken, verifySeller, getSellerDashboard);
router.get("/admin", verifyToken, verifyAdmin, getAdminDashboard);

export default router;
