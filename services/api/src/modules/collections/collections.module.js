import { lockTenantForUpdate } from "../organization-management/tenant/index.js";
import { pool } from "../../config/database.js";
import { PostgresUnitOfWork } from "../../config/PostgresUnitOfWork.js";
import { auditLogService } from "../../shared/audit-logging/index.js";
import { notificationService } from "../../shared/notifications/index.js";
import { authorizationService } from "../../system-foundations/authorization/index.js";
import { ownerRecipientIds } from "../organization-management/employee/index.js";
import { PostgresPaymentRepository } from "./infrastructure/PostgresPaymentRepository.js";
import { PaymentService } from "./application/PaymentService.js";

import { PaymentQueries } from "./application/PaymentQueries.js";
import { PaymentController, createPaymentRoutes } from "./presentation/payment-routes.js";
import { ReceiptService } from "../../shared/receipts/ReceiptService.js";

const dependencies = {
    unitOfWork:new PostgresUnitOfWork(pool), authorization:authorizationService,
    repository:(actor, client) => new PostgresPaymentRepository(actor, client)
};

export function createPaymentService(saleService) {
    return new PaymentService({
        ...dependencies, lockTenantForUpdate, sales:saleService, audit:auditLogService, notifications:notificationService,
        ownerRecipientIds
    });
}

const queries = new PaymentQueries(dependencies);
export const receiptService = new ReceiptService({payment:queries.receipt.bind(queries)});

export function createCollectionsRoutes(saleService) {
    const controller = new PaymentController(createPaymentService(saleService), queries, receiptService);
    return createPaymentRoutes(controller);
}

// Wire the approved Sales service here when its transaction interfaces are available.
export const paymentRoutes = createCollectionsRoutes();
