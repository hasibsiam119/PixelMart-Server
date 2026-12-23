import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifySeller } from "../../middleware/verifySeller.js";
import { listSellerSales } from "./salesController.js";
import { getSellerEarnings } from "./earningsController.js";
import { listSellerReviews } from "./reviewsController.js";

const router = Router();

router.use(verifyToken, verifySeller);

router.get("/sales", listSellerSales);
router.get("/earnings", getSellerEarnings);
router.get("/reviews", listSellerReviews);

export default router;
