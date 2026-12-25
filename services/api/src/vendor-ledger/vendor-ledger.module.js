import { pool } from "../config/database.js";
import { PostgresUnitOfWork } from "../config/PostgresUnitOfWork.js";
import { auditLogService } from "../shared/audit-loging/index.js";
import { notificationService } from "../shared/notifications/index.js";
import { vendorService } from "../vendor/vendor.module.js";
import { VendorPaymentService } from "./application/services/VendorPaymentService.js";
import { VendorLedgerService } from "./application/services/VendorLedgerService.js";
import { PostPurchaseReturn } from "./application/usecases/post-purchase-return.js";
import { ReconcilePurchaseReturnAllocations } from "./application/usecases/reconcile-purchase-return-allocations.js";
import { PostPurchaseReceipt } from "./application/usecases/post-purchase-receipt.js";
import { PostPurchaseAdjustment } from "./application/usecases/post-purchase-adjustment.js";
import { ReadVendorLedger } from "./application/usecases/read-vendor-ledger.js";
import { ReadVendorPayments } from "./application/usecases/read-vendor-payments.js";
import { CreateVendorPayment } from "./application/usecases/create-vendor-payment.js";
import { ApproveVendorPayment } from "./application/usecases/approve-vendor-payment.js";
import { RejectVendorPayment } from "./application/usecases/reject-vendor-payment.js";
import { SubmitVendorPayment } from "./application/usecases/submit-vendor-payment.js";
import { UpdateVendorPayment } from "./application/usecases/update-vendor-payment.js";
import { AllocateVendorPayment } from "./application/usecases/allocate-vendor-payment.js";
import { CorrectVendorPayment } from "./application/usecases/correct-vendor-payment.js";
import { PostgresVendorPaymentRepository } from "./infrastructure/postgres-vendor-payment-repository.js";
import { PostgresVendorLedgerRepository } from "./infrastructure/postgres-vendor-ledger-repository.js";
import { createFinancialController } from "./presentation/vendor-payment-controller.js";
import { createVendorPaymentRoutes } from "./presentation/vendor-payment-routes.js";
import { createVendorLedgerRoutes } from "./presentation/vendor-ledger-routes.js";

const work=new PostgresUnitOfWork(pool);
const payments=(client,actor)=>new PostgresVendorPaymentRepository(client,actor);
const ledger=(client,actor)=>new PostgresVendorLedgerRepository(client,actor);
const approve=new ApproveVendorPayment();
export const vendorLedgerService=new VendorLedgerService({
    work,vendors:vendorService,repository:ledger,access:payments,receipt:new PostPurchaseReceipt(),
    returns:new PostPurchaseReturn(),adjustment:new PostPurchaseAdjustment(),read:new ReadVendorLedger()
});
export const vendorPaymentService=new VendorPaymentService({
    work,vendors:vendorService,repository:payments,ledger,audit:auditLogService,notifications:notificationService,
    approve,create:new CreateVendorPayment(approve),read:new ReadVendorPayments(),update:new UpdateVendorPayment(),
    submit:new SubmitVendorPayment(),reject:new RejectVendorPayment(),allocate:new AllocateVendorPayment(),
    reconcile:new ReconcilePurchaseReturnAllocations(),correct:new CorrectVendorPayment()
});
export const vendorLedgerRoutes=createVendorLedgerRoutes(createFinancialController(vendorLedgerService));
export const vendorPaymentRoutes=createVendorPaymentRoutes(createFinancialController(vendorPaymentService));
