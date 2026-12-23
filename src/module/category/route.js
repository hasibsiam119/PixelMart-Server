import { Router } from "express";
import { listActiveCategories } from "./controller.js";

const router = Router();

router.get("/", listActiveCategories);

export default router;
