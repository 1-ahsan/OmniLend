import express from "express";
import { vendorRoutes } from "./vendor/vendor.module.js";
import { authRoutes, authenticate } from "./security/authentication/index.js";
// import { authorize } from "./security/authorization/index.js"
import { tenant } from "./tenant/index.js"


const app = express();

// CORS Middleware to allow requests from SaaS Admin and other frontend apps
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    message: "Backend is running.",
  });
});

app.use("/api/vendors", authenticate,vendorRoutes); // tocken
app.use("/api/auth", authRoutes);
app.use("/api/tenant",tenant);

// Handle unknown routes.
app.use((req, res) => {
  res.status(404).json({
    message: "Route not found.",
  });
});

// Central error handler.
app.use((error, req, res, next) => {
  console.error(error);

  if (res.headersSent) {
    return next(error);
  }

  const statusCode = error.statusCode || 500;

  return res.status(statusCode).json({
    message:
      statusCode < 500
        ? error.message
        : "An unexpected server error occurred.",
  });
});

export default app;