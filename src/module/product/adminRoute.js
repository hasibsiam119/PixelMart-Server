import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import {
  listProducts,
  getProduct,
  approveProduct,
  rejectProduct,
  archiveProduct,
  deleteProduct,
} from "./adminController.js";

const router = Router();

router.use(verifyToken, verifyAdmin);

router.get("/", listProducts);
router.get("/:id", getProduct);
router.patch("/:id/approve", approveProduct);
router.patch("/:id/reject", rejectProduct);
router.patch("/:id/archive", archiveProduct);
router.delete("/:id", deleteProduct);

export default router;
