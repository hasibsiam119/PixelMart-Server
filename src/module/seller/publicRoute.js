import { Router } from "express";
import { getPublicSellerProfile } from "./publicController.js";

const router = Router();

router.get("/:id", getPublicSellerProfile);

export default router;
