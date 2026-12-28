import { vendorLedgerService } from "../vendor-ledger/vendor-ledger.module.js";
import { authorizationService } from "../../../system-foundations/authorization/index.js";
import { pool } from "../../../config/database.js";
import { PostgresUnitOfWork } from "../../../config/PostgresUnitOfWork.js";
import { auditLogService } from "../../../shared/audit-logging/index.js";
import { notificationService } from "../../../shared/notifications/index.js";
import { inventoryService } from "../../inventory/serialized-stock/inventory.module.js";
import { vendorService } from "../vendor/vendor.module.js";
import { PurchaseService } from "./application/services/PurchaseService.js";
import { CreatePurchase } from "./application/usecases/create-purchase.js";
import { ApprovePurchase } from "./application/usecases/approve-purchase.js";
import { RejectPurchase } from "./application/usecases/reject-purchase.js";
import { UpdatePurchase } from "./application/usecases/update-purchase.js";
import { SubmitPurchase } from "./application/usecases/submit-purchase.js";
import { CorrectPurchase } from "./application/usecases/correct-purchase.js";
import { ReadPurchases } from "./application/usecases/read-purchases.js";
import { PostgresPurchaseRepository } from "./infrastructure/postgres-purchase-repository.js";
import { createPurchaseController } from "./presentation/purchase-controller.js";
import { createPurchaseRoutes } from "./presentation/purchase-routes.js";

const approve=new ApprovePurchase(inventoryService,vendorLedgerService);
export const purchaseService=new PurchaseService({
    authorizationService,
    work:new PostgresUnitOfWork(pool),repository:(client,actor)=>new PostgresPurchaseRepository(client,actor),
    audit:auditLogService,notifications:notificationService,vendors:vendorService,
    create:new CreatePurchase(vendorService,approve),approve,read:new ReadPurchases(),
    update:new UpdatePurchase(),submit:new SubmitPurchase(),reject:new RejectPurchase(),correct:new CorrectPurchase(vendorLedgerService)
});
export const purchaseRoutes=createPurchaseRoutes(createPurchaseController(purchaseService));
