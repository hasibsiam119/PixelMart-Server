import { createRemoteJWKSet, jwtVerify, errors } from "jose";
import { getDB } from "../config/db.js";
import { idFilter } from "../utils/idFilter.js";

let JWKS;

function getJWKS() {
  if (JWKS) return JWKS;

  if (!process.env.CLIENT_URL) {
    throw new Error("CLIENT_URL is not configured");
  }

  const clientURL = process.env.CLIENT_URL.replace(/\/+$/, "");
  JWKS = createRemoteJWKSet(new URL(`${clientURL}/api/auth/jwks`));
  return JWKS;
}

export async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json({
      message: "Authorization token is required",
      code: "TOKEN_MISSING",
    });
  }

  const [scheme, token] = authHeader.split(" ");

  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({
      message: "Use: Authorization: Bearer <token>",
      code: "TOKEN_MALFORMED",
    });
  }

  let payload;
  try {
    const options = {};
    if (process.env.JWT_ISSUER) options.issuer = process.env.JWT_ISSUER;
    ({ payload } = await jwtVerify(token, getJWKS(), options));
  } catch (error) {
    if (error instanceof errors.JWTExpired) {
      return res.status(401).json({
        message: "Token has expired. Please log in again",
        code: "TOKEN_EXPIRED",
      });
    }
    console.error("JWT verification failed:", error.message);
    return res.status(401).json({
      message: "Invalid token",
      code: "TOKEN_INVALID",
    });
  }

  try {
    const userId = payload.sub ?? payload.id;
    if (!userId) {
      return res.status(401).json({ message: "Invalid token", code: "TOKEN_INVALID" });
    }

    // Role and status must always come from the database, never from the token or client.
    const user = await getDB()
      .collection("user")
      .findOne(idFilter(userId), {
        projection: { name: 1, email: 1, image: 1, role: 1, status: 1 },
      });

    if (!user) {
      return res.status(401).json({ message: "User not found", code: "USER_NOT_FOUND" });
    }

    if (user.status === "blocked") {
      return res.status(403).json({
        message: "Your account has been blocked",
        code: "ACCOUNT_BLOCKED",
      });
    }

    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      image: user.image,
      role: user.role ?? "buyer",
      status: user.status ?? "active",
    };

    next();
  } catch (error) {
    next(error);
  }
}
