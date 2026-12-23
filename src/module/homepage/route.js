import { Router } from "express";
import {
  getFeaturedProducts,
  getTrendingProducts,
  getFeaturedCreators,
} from "./controller.js";

const router = Router();

// Public homepage content
router.get("/featured-products", getFeaturedProducts);
router.get("/trending-products", getTrendingProducts);
router.get("/featured-creators", getFeaturedCreators);

export default router;
