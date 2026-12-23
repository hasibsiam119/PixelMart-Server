import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyBuyer } from "../../middleware/verifyBuyer.js";
import { listDownloads, downloadProduct } from "./controller.js";

const router = Router();

router.use(verifyToken, verifyBuyer);

router.get("/", listDownloads);
router.post("/:productId", downloadProduct);

export default router;
