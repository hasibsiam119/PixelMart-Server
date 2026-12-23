import { Router } from "express";
import { getFeaturedProducts } from "./controller.js";

const router = Router();

// Public homepage content
router.get("/featured-products", getFeaturedProducts);

export default router;
