import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyBuyer } from "../../middleware/verifyBuyer.js";
import { submitApplication, getMyApplication } from "./controller.js";

const router = Router();

router.post("/", verifyToken, verifyBuyer, submitApplication);
router.get("/me", verifyToken, getMyApplication);

export default router;