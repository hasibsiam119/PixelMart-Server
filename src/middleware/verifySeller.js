import { authorizeRoles } from "./authorizeRoles.js";
export const verifySeller = authorizeRoles("seller");
