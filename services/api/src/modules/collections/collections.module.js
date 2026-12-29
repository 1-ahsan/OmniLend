import { compensationService } from "../organization-policies/index.js";
import { saleService } from "../sales/sale/sale.module.js";
import { SaleReceivables } from "../sales/sale/application/SaleReceivables.js";
import { pool } from "../../config/database.js";
import { PostgresUnitOfWork } from "../../config/PostgresUnitOfWork.js";
import { auditLogService } from "../../shared/audit-logging/index.js";
import { notificationService } from "../../shared/notifications/index.js";
import { authorizationService } from "../../system-foundations/authorization/index.js";
import { HandoverService } from "./application/HandoverService.js";
import { PostgresHandoverRepository } from "./infrastructure/PostgresHandoverRepository.js";
import { HandoverController, createHandoverRoutes } from "./presentation/handover-routes.js";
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

export function createPaymentService(saleService,compensation) {
    return new PaymentService({
        ...dependencies, compensation, sales:saleService, audit:auditLogService, notifications:notificationService,
        ownerRecipientIds
    });
}

const queries = new PaymentQueries(dependencies);
export const handoverService = new HandoverService({
    ...dependencies, audit:auditLogService, notifications:notificationService, ownerRecipientIds,
    handoverRepository:(actor,client) => new PostgresHandoverRepository(actor,client)
});
export const receiptService = new ReceiptService({
    payment:queries.receipt.bind(queries),
    cash_handover:handoverService.receipt.bind(handoverService)
});
export const handoverRoutes = createHandoverRoutes(new HandoverController(handoverService,receiptService));

export function createCollectionsRoutes(saleService,compensation) {
    const controller = new PaymentController(createPaymentService(saleService,compensation), queries, receiptService);
    return createPaymentRoutes(controller);
}

export const paymentService = createPaymentService(new SaleReceivables(saleService),compensationService);
export const paymentRoutes = createPaymentRoutes(new PaymentController(paymentService,queries,receiptService));
