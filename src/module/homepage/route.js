import { Router } from "express";
import { getFeaturedProducts, getTrendingProducts } from "./controller.js";

const router = Router();

// Public homepage content
router.get("/featured-products", getFeaturedProducts);
router.get("/trending-products", getTrendingProducts);

export default router;
