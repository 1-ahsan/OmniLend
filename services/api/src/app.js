import { getDashboardFinancials } from "./modules/dashboard/application/DashboardFinancials.js";
import { createDashboardRoutes } from "./modules/dashboard/dashboard.module.js";
import { saleRoutes } from "./modules/sales/sale/sale.module.js";
import { paymentRoutes, handoverRoutes } from "./modules/collections/collections.module.js";
import { saleDraftRoutes } from "./modules/sales/sale-draft/sale-draft.module.js";
import {stockTransferRoutes} from "./modules/inventory/stock-transfer/stock-transfer.module.js";
import express from "express";
import { employeeRouter } from "./modules/organization-management/employee/index.js";
import { monthlySalaryRouter, saleApprovalPolicyRouter, commercialPricingRouter, installmentDurationRouter, participationLimitRouter, designationRouter, salaryPolicyRouter, managerLimitRouter, attendancePolicyRouter, holidayRouter, bonusPolicyRouter } from "./modules/organization-policies/index.js";
import { notificationRouter } from './shared/notifications/index.js';
import { inventoryRoutes } from "./modules/inventory/serialized-stock/inventory.module.js";
import { vendorLedgerRoutes, vendorPaymentRoutes } from "./modules/procurement/vendor-ledger/vendor-ledger.module.js";
import { purchaseReturnRoutes } from "./modules/procurement/purchase-return/purchase-return.module.js";
import { purchaseRoutes } from "./modules/procurement/purchase/purchase.module.js";
import { vendorRoutes } from "./modules/procurement/vendor/vendor.module.js";
import { personRoutes,personCorrectionRoutes } from "./modules/identity/person/person.module.js";
import { customerRoutes } from "./modules/identity/customer/customer.module.js";
import { authRoutes, authenticate, authenticateCashCancellation, authenticateCashPosting } from "./system-foundations/authentication/index.js";
// import { authorize } from "./system-foundations/authorization/index.js"
import { tenant } from "./modules/organization-management/tenant/index.js"
import cors from "cors";
import { branch,manager } from './modules/organization-management/index.js'
import { moneyJson } from "./shared/presentation/moneyJson.js";
import { createInstallmentPlanBodyParser } from "./modules/product-installment/presentation/routers/InstallmentPlanRouter.js";
import { productRouter, installmentPlanRouter } from './modules/product-installment/index.js';


const app = express();

app.use("/api", createInstallmentPlanBodyParser());
app.post("/api/cash-handovers", moneyJson("amount"));
app.post("/api/cash-handovers/:id/decide", moneyJson("countedAmount"));
app.post("/api/payments", moneyJson("amount"));
app.patch("/api/tenant/:id/payment", moneyJson("amount"));
app.use("/api/organization-policies/commercial-pricing", moneyJson(
    "minimumCashMarkupPercent", "minimumInstallmentMarkupPercent", "minimumDownPaymentPercent"
));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    message: "Backend is running.",
  });
});

app.use(cors({
    origin: process.env.DEMO_CORS_ORIGINS?.split(",") ?? [
        "http://localhost:4271",
        "http://127.0.0.1:4271",
        "http://localhost:4272",
        "http://127.0.0.1:4272",
        "http://localhost:4273",
        "http://127.0.0.1:4273"
    ],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
}));

app.use(express.json());

app.use("/api/dashboard", authenticate, createDashboardRoutes({ getDashboardFinancials }));
app.use("/api/compensation", authenticate, monthlySalaryRouter);
app.use("/api/policies/sale-approval", authenticate, saleApprovalPolicyRouter);
app.use("/api/organization-policies/commercial-pricing", authenticate, commercialPricingRouter);
app.use("/api/organization-policies/installment-duration", authenticate, installmentDurationRouter);
app.use("/api/organization-policies/participation-limits", authenticate, participationLimitRouter);
app.use("/api/organization-policies/bonus-policies", authenticate, bonusPolicyRouter);
app.use("/api/organization-policies/attendance-policies", authenticate, attendancePolicyRouter);
app.use("/api/organization-policies/holidays", authenticate, holidayRouter);
app.use("/api/organization-policies/salary-policies", authenticate, salaryPolicyRouter);
app.use("/api/organization-policies/manager-limits", authenticate, managerLimitRouter);
app.use("/api/organization-policies/designations", authenticate, designationRouter);
app.use("/api/notifications", authenticate, notificationRouter);
app.use(["/api/cash-handovers", "/api/payments", "/api/persons", "/api/person-corrections", "/api/customers", "/api/sale-drafts"], (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use("/api", saleRoutes);
app.use("/api/cash-handovers", (req,res,next) => {
    const cancel = req.method === "POST" && /^\/[^/]+\/cancel\/?$/i.test(req.path);
    return (cancel ? authenticateCashCancellation : authenticate)(req,res,next);
}, handoverRoutes);
app.use("/api/payments", (req,res,next) => {
    const posting = req.method === "POST" && /^\/(?:[^/]+\/confirm\/?)?$/i.test(req.path);
    return (posting ? authenticateCashPosting : authenticate)(req,res,next);
}, paymentRoutes);
app.use("/api/sale-drafts", authenticate, saleDraftRoutes);
app.use("/api/persons", authenticate, personRoutes);
app.use("/api/person-corrections", authenticate, personCorrectionRoutes);
app.use("/api/customers", authenticate, customerRoutes);
app.use("/api/inventory", authenticate, inventoryRoutes);
app.use("/api/stock-transfers", authenticate, stockTransferRoutes);
app.use("/api/vendors", authenticate, vendorLedgerRoutes);
app.use("/api/vendor-payments", authenticate, vendorPaymentRoutes);
app.use("/api/purchase-returns", authenticate, purchaseReturnRoutes);
app.use("/api/purchases", authenticate, purchaseRoutes);
app.use("/api/vendors", authenticate,vendorRoutes); // tocken
app.use("/api/auth", authRoutes);
app.use("/api/tenant", authenticate,tenant);
app.use("/api/branch",authenticate,branch);
app.use("/api/employees",authenticate,employeeRouter);
app.use("/api/manager",authenticate,manager);
app.use("/api", installmentPlanRouter);
app.use("/api/product", productRouter);

// Handle unknown routes.
app.use((req, res) => {
  res.status(404).json({
    message: "Route not found.",
  });
});

// Central error handler.
app.use((error, req, res, next) => {
  if (error.statusCode === 409 && error.code === "PARTICIPATION_LIMIT_EXCEEDED") {
    const { message, code, position, category } = error;
    return res.status(409).json({ message, code, position, category });
  }
  if (error.statusCode === 409 && error.code === "STALE_PARTICIPATION_POLICY") {
    return res.status(409).json({ message: error.message, code: error.code });
  }
  if (error.constraint === "pending_branch_corrections") {
    return res.status(409).json({ message: "Pending corrections changed during closure. Retry the branch operation." });
  }
  if (error.constraint === "unsettled_operator_cash") {
    return res.status(409).json({message:"Resolve Operator custody and pending cash handovers first."});
  }
  if (error.constraint === "unsettled_sale") {
    return res.status(409).json({message:"Settle outstanding sale obligations before branch closure."});
  }
  if (error.constraint === "operator_transfer_due") {
    return res.status(409).json({message:"Operator transfer is due. New cash posting is blocked."});
  }
  if (error.constraint === "cash_available") {
    return res.status(409).json({message:"Insufficient unreserved Operator cash."});
  }
  if (error.constraint === "active_employee_assignment") {
    return res.status(409).json({ message: "Active employees still use this branch or designation." });
  }
  if (!error.statusCode || error.statusCode >= 500) console.error("API request failed", error.code ?? error.name);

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