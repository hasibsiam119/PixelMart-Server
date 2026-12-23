import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyBuyer } from "../../middleware/verifyBuyer.js";
import { listReviews, createReview, updateReview, deleteReview } from "./controller.js";

const router = Router({ mergeParams: true });

router.get("/", listReviews);
router.post("/", verifyToken, verifyBuyer, createReview);
router.patch("/:reviewId", verifyToken, verifyBuyer, updateReview);
router.delete("/:reviewId", verifyToken, verifyBuyer, deleteReview);

export default router;
