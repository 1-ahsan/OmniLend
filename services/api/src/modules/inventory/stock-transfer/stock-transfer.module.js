import { authorizationService } from "../../../system-foundations/authorization/index.js";
import {pool} from "../../../config/database.js";
import {PostgresUnitOfWork} from "../../../config/PostgresUnitOfWork.js";
import {auditLogService} from "../../../shared/audit-logging/index.js";
import {notificationService} from "../../../shared/notifications/index.js";
import {inventoryService} from "../serialized-stock/inventory.module.js";
import {PostgresStockTransferRepository} from "./infrastructure/postgres-stock-transfer-repository.js";
import {StockTransferService} from "./application/services/StockTransferService.js";
import {createStockTransferController} from "./presentation/stock-transfer-controller.js";
import {createStockTransferRoutes} from "./presentation/stock-transfer-routes.js";
import {CreateStockTransfer} from "./application/usecases/create-stock-transfer.js";
import {ApproveStockTransfer} from "./application/usecases/approve-stock-transfer.js";
import {RejectStockTransfer} from "./application/usecases/reject-stock-transfer.js";
import {CancelStockTransfer} from "./application/usecases/cancel-stock-transfer.js";
import {DispatchStockTransfer} from "./application/usecases/dispatch-stock-transfer.js";
import {ReceiveStockTransfer} from "./application/usecases/receive-stock-transfer.js";
import {ResolveStockTransfer} from "./application/usecases/resolve-stock-transfer.js";
import {ReadStockTransfers} from "./application/usecases/read-stock-transfers.js";

const service=new StockTransferService({
    authorizationService,
    work:new PostgresUnitOfWork(pool),audit:auditLogService,notifications:notificationService,
    inventory:inventoryService,repository:(client,actor)=>new PostgresStockTransferRepository(client,actor),
    operations:{
        create:new CreateStockTransfer(),
        approve:new ApproveStockTransfer(),
        reject:new RejectStockTransfer(),
        cancel:new CancelStockTransfer(),
        dispatch:new DispatchStockTransfer(),
        receive:new ReceiveStockTransfer(),
        resolve:new ResolveStockTransfer(),
        read:new ReadStockTransfers()
    }
});
export const stockTransferRoutes=createStockTransferRoutes(createStockTransferController(service));
