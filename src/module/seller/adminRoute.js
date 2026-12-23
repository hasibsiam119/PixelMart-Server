import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import {
  listApplications,
  getApplication,
  approveApplication,
  rejectApplication,
} from "./controller.js";

const router = Router();

// Every route below needs a valid token AND the admin role
router.use(verifyToken, verifyAdmin);

router.get("/", listApplications);
router.get("/:userId", getApplication);
router.patch("/:userId/approve", approveApplication);
router.patch("/:userId/reject", rejectApplication);

export default router;