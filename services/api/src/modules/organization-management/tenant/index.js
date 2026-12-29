import { pool } from "../../../config/database.js";
import { authorizationService } from "../../../system-foundations/authorization/index.js";

import { PostgresTenantRepository } from "./infrastructure/repositories/PostgresTenantRepository.js";

import CreateTenant from "./application/usecases/CreateTenant.js";
import SearchById from "./application/usecases/SearchTenantById.js";
import GetAllTenants from "./application/usecases/GetAllTenant.js";
import SearchByEmail from "./application/usecases/SearchTenantByEmail.js";
import UpdateTenant from "./application/usecases/UpdateTenant.js";
import SoftDeleteTenant from "./application/usecases/softDeleteTenant.js";
import SuspendTenant from "./application/usecases/SuspendTenant.js";
import ActivateTenant from "./application/usecases/ActivateTenant.js";
import UpdateTenantPayment from "./application/usecases/UpdateTenantPayment.js";
import GetTenantOverview from "./application/usecases/GetTenantOverview.js";

import { TenantController } from './presentation/controllers/TenantController.js'
import { createTenantRoutes } from "./presentation/routers/TenantRouter.js"

import {PostgresUnitOfWork} from "../../../config/PostgresUnitOfWork.js"

import TenantAudit from "./application/TenantAudit.js";
import { auditLogService } from "../../../shared/audit-logging/index.js";
import {userService} from "../../../system-foundations/users/index.js";

import {TenantService} from "./TenantServices.js"


// Repository instance
const tenantRepository = new PostgresTenantRepository(pool);

export async function lockTenantForUpdate(tenantId, client) {
    if (typeof client?.query !== "function" || client.getTransactionStatus?.() !== "T") {
        throw new Error("lockTenantForUpdate requires an active transaction");
    }
    return tenantRepository.findByIdForUpdate(tenantId, client);
}


const postgresUnitOfWork = new PostgresUnitOfWork(pool);

const tenantAudit = new TenantAudit(auditLogService);

// Use case instances
const createTenant = new CreateTenant(
    tenantRepository,
    postgresUnitOfWork,
    userService,
    tenantAudit,
    authorizationService
);
const getTenantById = new SearchById(tenantRepository);
const getAllTenants = new GetAllTenants(tenantRepository);
const searchTenantByEmail = new SearchByEmail(tenantRepository);
const updateTenant = new UpdateTenant(tenantRepository, postgresUnitOfWork, tenantAudit, authorizationService);
const deleteTenant = new SoftDeleteTenant(tenantRepository, postgresUnitOfWork, userService, tenantAudit, authorizationService);
const suspendTenant = new SuspendTenant(tenantRepository, postgresUnitOfWork, tenantAudit, authorizationService);
const activateTenant = new ActivateTenant(tenantRepository, postgresUnitOfWork, tenantAudit, authorizationService);
const updatePayment = new UpdateTenantPayment(tenantRepository, postgresUnitOfWork, tenantAudit, authorizationService);
const getTenantOverview = new GetTenantOverview(tenantRepository);

// Controller instance
const tenantController = new TenantController({
    createTenant,
    getTenantById,
    getAllTenants,
    searchByEmail: searchTenantByEmail,
    updateTenant,
    deleteTenant,
    suspendTenant,
    activateTenant,
    updatePayment,
    getTenantOverview,
});

// Router

export const tenant = createTenantRoutes(tenantController);

export const tenantService = new TenantService(tenantRepository);
