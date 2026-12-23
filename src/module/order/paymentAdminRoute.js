import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { listPayments } from "./adminController.js";

const router = Router();

router.use(verifyToken, verifyAdmin);

router.get("/", listPayments);

export default router;
