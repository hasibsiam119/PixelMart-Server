import { Router } from "express";
import { listProducts, getProductDetail } from "./controller.js";

const router = Router();

router.get("/", listProducts);
router.get("/:idOrSlug", getProductDetail);

export default router;
