import { pool } from "../../../config/database.js";
import { PostgresUnitOfWork } from "../../../config/PostgresUnitOfWork.js";
import { PostgresInventoryRepository } from "../../inventory/serialized-stock/infrastructure/postgres-inventory-repository.js";
import { commercialPolicyService } from "../../organization-policies/index.js";
import { CommercialQuotationService } from "./application/CommercialQuotationService.js";

export const commercialQuotationService = new CommercialQuotationService(
    new PostgresInventoryRepository(pool), commercialPolicyService, new PostgresUnitOfWork(pool)
);
