import { authorizationService } from "../../../system-foundations/authorization/index.js";
import { pool } from "../../../config/database.js";
import { PostgresUnitOfWork } from "../../../config/PostgresUnitOfWork.js";
import { auditLogService } from "../../../shared/audit-logging/index.js";
import { notificationService } from "../../../shared/notifications/index.js";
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
    authorizationService,
    work,vendors:vendorService,repository:payments,ledger,audit:auditLogService,notifications:notificationService,
    approve,create:new CreateVendorPayment(approve),read:new ReadVendorPayments(),update:new UpdateVendorPayment(),
    submit:new SubmitVendorPayment(),reject:new RejectVendorPayment(),allocate:new AllocateVendorPayment(),
    reconcile:new ReconcilePurchaseReturnAllocations(),correct:new CorrectVendorPayment()
});
export function createProcurementAccess(client, actor) {
    const requireTransaction = () => {
        if (typeof client?.query !== "function" || client.getTransactionStatus?.() !== "T") {
            throw new Error("Procurement access requires an active transaction");
        }
    };
    requireTransaction();
    const repository = payments(client, actor);
    return Object.freeze({
        async lockBranch() {
            requireTransaction();
            // Returns always use the actor's branch. Never forward a payment ID.
            return repository.lockBranch();
        },
        async authorize(permission) {
            requireTransaction();
            return repository.authorize(permission);
        }
    });
}

export const returnLedger = Object.freeze({ postReturn: vendorLedgerService.postReturn.bind(vendorLedgerService) });
export const returnPayments = Object.freeze({ reconcileReturn: vendorPaymentService.reconcileReturn.bind(vendorPaymentService) });

export const vendorLedgerRoutes=createVendorLedgerRoutes(createFinancialController(vendorLedgerService));
export const vendorPaymentRoutes=createVendorPaymentRoutes(createFinancialController(vendorPaymentService));
