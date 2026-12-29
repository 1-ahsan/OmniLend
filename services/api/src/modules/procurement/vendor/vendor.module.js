import { authorizationService } from "../../../system-foundations/authorization/index.js";
import { pool } from "../../../config/database.js";
import { PostgresUnitOfWork } from "../../../config/PostgresUnitOfWork.js";
import { lockTenantForUpdate } from "../../organization-management/tenant/index.js";
import { auditLogService } from "../../../shared/audit-logging/index.js";
import { VendorService } from "./application/VendorService.js";
import { CreateVendor } from "./application/create-vendor.js";
import { SearchVendors } from "./application/search-vendors.js";
import { GetVendorById } from "./application/get-vendor-by-id.js";
import { UpdateVendor } from "./application/update-vendor.js";
import { ChangeVendorStatus } from "./application/change-vendor-status.js";
import { createPostgresVendorRepository } from "./infrastructure/postgres-vendor-repository.js";
import { createVendorController } from "./presentation/vendor-controller.js";
import { createVendorRoutes } from "./presentation/vendor-routes.js";

const repository = createPostgresVendorRepository(pool);
export const vendorService = new VendorService({
    authorizationService,
    repository, audit: auditLogService, lockTenantForUpdate,
    unitOfWork: new PostgresUnitOfWork(pool),
    createVendor: new CreateVendor(repository),
    searchVendors: new SearchVendors(repository),
    getVendor: new GetVendorById(repository),
    updateVendor: new UpdateVendor(repository),
    status: new ChangeVendorStatus(repository)
});

export const vendorRoutes = createVendorRoutes(createVendorController(vendorService));
