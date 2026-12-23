import { Router } from "express";
import {
  getFeaturedProducts,
  getTrendingProducts,
  getFeaturedCreators,
  getCustomerReviews,
} from "./controller.js";

const router = Router();

// Public homepage content
router.get("/featured-products", getFeaturedProducts);
router.get("/trending-products", getTrendingProducts);
router.get("/featured-creators", getFeaturedCreators);
router.get("/customer-reviews", getCustomerReviews);

export default router;
