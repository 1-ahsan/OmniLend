import { pool } from "../config/database.js";
import { auditLogService } from "../shared/audit-loging/index.js";
import { InventoryService } from "./application/services/InventoryService.js";
import { ReadInventory } from "./application/usecases/read-inventory.js";
import { ReturnInventoryUnits } from "./application/usecases/return-inventory-units.js";
import { ReceiveInventoryUnits } from "./application/usecases/receive-inventory-units.js";
import { PostgresInventoryRepository } from "./infrastructure/postgres-inventory-repository.js";
import { createInventoryController } from "./presentation/inventory-controller.js";
import { createInventoryRoutes } from "./presentation/inventory-routes.js";

const repository = new PostgresInventoryRepository(pool);
export const inventoryService = new InventoryService(
    new ReadInventory(repository), new ReceiveInventoryUnits(repository, auditLogService), new ReturnInventoryUnits(repository)
);
export const inventoryRoutes = createInventoryRoutes(createInventoryController(inventoryService));
