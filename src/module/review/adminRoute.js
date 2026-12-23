import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { listAdminReviews, deleteAdminReview } from "./adminController.js";

const router = Router();

router.use(verifyToken, verifyAdmin);

router.get("/", listAdminReviews);
router.delete("/:id", deleteAdminReview);

export default router;
