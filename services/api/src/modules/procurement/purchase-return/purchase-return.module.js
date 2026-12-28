import { authorizationService } from "../../../system-foundations/authorization/index.js";
import {pool} from "../../../config/database.js";
import {PostgresUnitOfWork} from "../../../config/PostgresUnitOfWork.js";
import {auditLogService} from "../../../shared/audit-logging/index.js";
import {notificationService} from "../../../shared/notifications/index.js";
import {inventoryService} from "../../inventory/serialized-stock/inventory.module.js";
import {createProcurementAccess,returnLedger,returnPayments} from "../vendor-ledger/vendor-ledger.module.js";
import {CreatePurchaseReturn} from "./application/usecases/create-purchase-return.js";
import {UpdatePurchaseReturn} from "./application/usecases/update-purchase-return.js";
import {SubmitPurchaseReturn} from "./application/usecases/submit-purchase-return.js";
import {RejectPurchaseReturn} from "./application/usecases/reject-purchase-return.js";
import {ApprovePurchaseReturn} from "./application/usecases/approve-purchase-return.js";
import {ReadPurchaseReturns} from "./application/usecases/read-purchase-returns.js";
import {ReadReturnableUnits} from "./application/usecases/read-returnable-units.js";
import {PostgresPurchaseReturnRepository} from "./infrastructure/postgres-purchase-return-repository.js";
import {PurchaseReturnService} from "./application/services/PurchaseReturnService.js";
import {createPurchaseReturnController} from "./presentation/purchase-return-controller.js";
import {createPurchaseReturnRoutes} from "./presentation/purchase-return-routes.js";

const approve=new ApprovePurchaseReturn(inventoryService,returnLedger,returnPayments);
const service=new PurchaseReturnService({
    authorizationService,
    work:new PostgresUnitOfWork(pool),audit:auditLogService,notifications:notificationService,
    repository:(client,actor)=>new PostgresPurchaseReturnRepository(client,actor),
    access:createProcurementAccess,
    create:new CreatePurchaseReturn(approve),approve,update:new UpdatePurchaseReturn(),
    submit:new SubmitPurchaseReturn(),reject:new RejectPurchaseReturn(),
    read:new ReadPurchaseReturns(),eligible:new ReadReturnableUnits()
});
export const purchaseReturnRoutes=createPurchaseReturnRoutes(createPurchaseReturnController(service));
