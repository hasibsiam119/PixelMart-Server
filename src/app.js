import express from "express";
import cors from "cors";
import { databaseMiddleware } from "./middleware/databaseMiddleware.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import productRoutes from "./module/product/route.js";
import homepageRoutes from "./module/homepage/route.js";
import reviewRoutes from "./module/review/route.js";
import reviewAdminRoutes from "./module/review/adminRoute.js";
import userRoutes from "./module/user/route.js";
import userAdminRoutes from "./module/user/adminRoute.js";
import sellerRoutes from "./module/seller/route.js";
import sellerPublicRoutes from "./module/seller/publicRoute.js";
import sellerAdminRoutes from "./module/seller/adminRoute.js";
import sellerDashboardRoutes from "./module/seller/dashboardRoute.js";
import categoryRoutes from "./module/category/route.js";
import categoryAdminRoutes from "./module/category/adminRoute.js";
import sellerProductRoutes from "./module/product/sellerRoute.js";
import adminProductRoutes from "./module/product/adminRoute.js";
import { stripeWebhook } from "./module/payment/webhook.js";
import orderRoutes from "./module/order/route.js";
import cartRoutes from "./module/cart/route.js";
import downloadRoutes from "./module/download/route.js";
import orderAdminRoutes from "./module/order/adminRoute.js";
import paymentAdminRoutes from "./module/order/paymentAdminRoute.js";
import dashboardRoutes from "./module/dashboard/route.js";

const app = express();

const allowedOrigins = [
  process.env.CLIENT_URL?.replace(/\/+$/, ""),
  "http://localhost:3000",
].filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      const error = new Error("Not allowed by CORS");
      error.status = 403;
      callback(error);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// Stripe needs the raw body to verify the signature, so this route must come BEFORE express.json()
app.post("/webhooks/stripe", express.raw({ type: "application/json" }), databaseMiddleware, stripeWebhook);
app.use(express.json());

app.get("/", (req, res) => {
  res.send("PixelMart API is running");
});

app.use(databaseMiddleware);

app.use("/users", userRoutes);
app.use("/admin/users", userAdminRoutes);
app.use("/products", productRoutes);
app.use("/homepage", homepageRoutes);
app.use("/products/:productId/reviews", reviewRoutes);
app.use("/admin/reviews", reviewAdminRoutes);
app.use("/sellers", sellerPublicRoutes);
app.use("/seller-applications", sellerRoutes);
app.use("/admin/seller-applications", sellerAdminRoutes);
app.use("/categories", categoryRoutes);
app.use("/admin/categories", categoryAdminRoutes);
app.use("/seller/products", sellerProductRoutes);
app.use("/seller", sellerDashboardRoutes);
app.use("/admin/products", adminProductRoutes);
app.use("/orders", orderRoutes);
app.use("/cart", cartRoutes);
app.use("/downloads", downloadRoutes);
app.use("/admin/orders", orderAdminRoutes);
app.use("/admin/payments", paymentAdminRoutes);
app.use("/dashboard", dashboardRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
