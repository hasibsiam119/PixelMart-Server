import express from "express";
import cors from "cors";
import { databaseMiddleware } from "./middleware/databaseMiddleware.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
// import productRoutes from "./module/product/route.js";
import userRoutes from "./module/user/route.js";
import sellerRoutes from "./module/seller/route.js";
import sellerAdminRoutes from "./module/seller/adminRoute.js";
import categoryRoutes from "./module/category/route.js";
import categoryAdminRoutes from "./module/category/adminRoute.js";
import sellerProductRoutes from "./module/product/sellerRoute.js";
import adminProductRoutes from "./module/product/adminRoute.js";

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
app.use(express.json());

app.get("/", (req, res) => {
  res.send("PixelMart API is running");
});

app.use(databaseMiddleware);

app.use("/users", userRoutes);
// app.use("/products", productRoutes);
app.use("/seller-applications", sellerRoutes);
app.use("/admin/seller-applications", sellerAdminRoutes);
app.use("/categories", categoryRoutes);
app.use("/admin/categories", categoryAdminRoutes);
app.use("/seller/products", sellerProductRoutes);
app.use("/admin/products", adminProductRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
