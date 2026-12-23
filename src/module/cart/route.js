import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyBuyer } from "../../middleware/verifyBuyer.js";
import { getCart, addToCart, removeFromCart, checkoutCart } from "./controller.js";

const router = Router();

router.use(verifyToken, verifyBuyer);

router.get("/", getCart);
router.post("/", addToCart);
router.post("/checkout", checkoutCart);
router.delete("/:productId", removeFromCart);

export default router;
