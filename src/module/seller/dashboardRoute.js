import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifySeller } from "../../middleware/verifySeller.js";
import { listSellerSales } from "./salesController.js";

const router = Router();

router.use(verifyToken, verifySeller);

router.get("/sales", listSellerSales);

export default router;
