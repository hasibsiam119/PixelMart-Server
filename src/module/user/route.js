import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { getMe, updateMe } from "./controller.js";

const router = Router();

router.get("/me", verifyToken, getMe);
router.patch("/me", verifyToken, updateMe);

export default router;
