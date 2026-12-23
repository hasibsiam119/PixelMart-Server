import { authorizeRoles } from "./authorizeRoles.js";
export const verifyAdmin = authorizeRoles("admin");
