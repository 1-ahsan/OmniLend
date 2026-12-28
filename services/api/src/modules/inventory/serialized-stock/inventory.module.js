import { ResolveUnitCosts } from "./application/usecases/resolve-unit-costs.js";
import {ReserveTransferUnits} from "./application/usecases/reserve-transfer-units.js";
import {ReleaseTransferUnits} from "./application/usecases/release-transfer-units.js";
import {DispatchTransferUnits} from "./application/usecases/dispatch-transfer-units.js";
import {ReceiveTransferUnits} from "./application/usecases/receive-transfer-units.js";
import { pool } from "../../../config/database.js";
import { auditLogService } from "../../../shared/audit-logging/index.js";
import { InventoryService } from "./application/services/InventoryService.js";
import { ReadInventory } from "./application/usecases/read-inventory.js";
import { ReturnInventoryUnits } from "./application/usecases/return-inventory-units.js";
import { ReceiveInventoryUnits } from "./application/usecases/receive-inventory-units.js";
import { PostgresInventoryRepository } from "./infrastructure/postgres-inventory-repository.js";
import { createInventoryController } from "./presentation/inventory-controller.js";
import { createInventoryRoutes } from "./presentation/inventory-routes.js";

const repository = new PostgresInventoryRepository(pool);
export const inventoryService = new InventoryService(
    new ReadInventory(repository), new ReceiveInventoryUnits(repository, auditLogService), new ReturnInventoryUnits(repository), {
        reserve: new ReserveTransferUnits(repository),
        release: new ReleaseTransferUnits(repository),
        dispatch: new DispatchTransferUnits(repository),
        receive: new ReceiveTransferUnits(repository)
    }, new ResolveUnitCosts(repository)
);
export const inventoryRoutes = createInventoryRoutes(createInventoryController(inventoryService));
