import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyBuyer } from "../../middleware/verifyBuyer.js";
import { listDownloads, downloadProduct } from "./downloadController.js";

const router = Router();

router.use(verifyToken, verifyBuyer);

router.get("/", listDownloads);
router.get("/:productId", downloadProduct);

export default router;
