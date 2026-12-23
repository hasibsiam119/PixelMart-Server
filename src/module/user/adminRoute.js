import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import {
  listAdminUsers,
  getAdminUser,
  updateUserRole,
  blockUser,
  unblockUser,
} from "./adminController.js";

const router = Router();

router.use(verifyToken, verifyAdmin);

router.get("/", listAdminUsers);
router.get("/:id", getAdminUser);
router.patch("/:id/role", updateUserRole);
router.patch("/:id/block", blockUser);
router.patch("/:id/unblock", unblockUser);

export default router;
