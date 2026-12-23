import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import {
  listAllCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from "./controller.js";

const router = Router();

router.use(verifyToken, verifyAdmin);

router.get("/", listAllCategories);
router.post("/", createCategory);
router.patch("/:id", updateCategory);
router.delete("/:id", deleteCategory);

export default router;
