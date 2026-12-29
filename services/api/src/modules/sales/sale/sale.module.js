import { pool } from "../../../config/database.js";
import { PostgresUnitOfWork } from "../../../config/PostgresUnitOfWork.js";
import { auditLogService } from "../../../shared/audit-logging/index.js";
import { notificationService } from "../../../shared/notifications/index.js";
import { authorizationService } from "../../../system-foundations/authorization/index.js";
import { personService,personCorrectionService } from "../../identity/person/person.module.js";
import { customerService } from "../../identity/customer/customer.module.js";
import { guarantorService } from "../../identity/guarantor/guarantor.module.js";
import { compensationService, commercialPolicyService,participationLimitService } from "../../organization-policies/index.js";
import PostgresSaleApprovalPolicyRepository from "../../organization-policies/infrastructure/repositories/PostgresSaleApprovalPolicyRepository.js";
import { commercialQuotationService } from "../quotation/quotation.module.js";
import { assertApprovalAllowed } from "../sale-draft/sale-draft.module.js";
import { PostgresSaleDraftRepository } from "../sale-draft/infrastructure/PostgresSaleDraftRepository.js";
import { DraftKeys } from "../sale-draft/infrastructure/DraftKeys.js";
import { PostgresAllocationReader } from "../../collections/infrastructure/PostgresAllocationReader.js";
import { PostgresSaleRepository } from "./infrastructure/PostgresSaleRepository.js";
import { ApproveSale } from "./application/ApproveSale.js";
import { DeliverSale } from "./application/DeliverSale.js";
import { CancelSale } from "./application/CancelSale.js";
import { ReadSales } from "./application/ReadSales.js";
import { SaleService } from "./application/SaleService.js";
import { createSaleRoutes } from "./presentation/sale-routes.js";

export function createSaleService(collections,clock=()=>new Date(),compensation) {
    const shared = {
        transactions:new PostgresUnitOfWork(pool),authorization:authorizationService,
        repository:(actor,client)=>new PostgresSaleRepository(actor,client),
        collections,clock
    };
    return new SaleService({
        ...shared,compensation,read:new ReadSales(shared),audit:auditLogService,notifications:notificationService,
        approve:new ApproveSale({
            drafts:(actor,client)=>new PostgresSaleDraftRepository(actor,client),keys:()=>new DraftKeys(),
            approvalPolicy:new PostgresSaleApprovalPolicyRepository(),capacity:assertApprovalAllowed,
            limits:participationLimitService,policies:commercialPolicyService,quotation:commercialQuotationService,
            people:personService,corrections:personCorrectionService,customers:customerService,guarantors:guarantorService
        }),
        deliver:new DeliverSale(),cancel:new CancelSale()
    });
}

export const saleService = createSaleService(new PostgresAllocationReader(),undefined,compensationService);
export const saleRoutes = createSaleRoutes(saleService);
