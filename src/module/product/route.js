import { Router } from "express";
import { getProductDetail } from "./controller.js";

const router = Router();

router.get("/:idOrSlug", getProductDetail);

export default router;
