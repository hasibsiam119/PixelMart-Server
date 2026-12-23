import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifySeller } from "../../middleware/verifySeller.js";
import {
  createUploadUrl,
  createProduct,
  listMyProducts,
  getMyProduct,
  updateProduct,
  deleteProduct,
} from "./sellerController.js";

const router = Router();

router.use(verifyToken, verifySeller);

router.post("/upload-url", createUploadUrl);
router.post("/", createProduct);
router.get("/", listMyProducts);
router.get("/:id", getMyProduct);
router.patch("/:id", updateProduct);
router.delete("/:id", deleteProduct);

export default router;
