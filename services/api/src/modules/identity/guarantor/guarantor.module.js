import { pool } from "../../../config/database.js";
import { auditLogService } from "../../../shared/audit-logging/index.js";
import { personService } from "../person/person.module.js";
import { GuarantorService } from "./application/services/GuarantorService.js";
import { EstablishGuarantees } from "./application/usecases/EstablishGuarantees.js";
import { PostgresGuarantorRepository } from "./infrastructure/PostgresGuarantorRepository.js";

const repository = new PostgresGuarantorRepository(pool);
const approvalAccess = {
    guardApproval: personService.guardApproval.bind(personService),
    authorize: (actor, permission, client) => personService.authorize(actor, permission, client, true)
};
const participantIdentity = {
    resolveForApproval: personService.resolveForApproval.bind(personService)
};

export const guarantorService = new GuarantorService(
    approvalAccess,
    new EstablishGuarantees(repository, auditLogService, participantIdentity)
);
