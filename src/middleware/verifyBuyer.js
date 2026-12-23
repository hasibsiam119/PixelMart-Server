import { authorizeRoles } from "./authorizeRoles.js";
export const verifyBuyer = authorizeRoles("buyer");
