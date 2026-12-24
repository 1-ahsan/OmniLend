import { pool } from "../config/database.js";
import { auditLogService } from "../shared/audit-loging/index.js";
import { personService } from "../person/person.module.js";
import { GuarantorService } from "./application/services/GuarantorService.js";
import { EstablishGuarantees } from "./application/usecases/EstablishGuarantees.js";
import { PostgresGuarantorRepository } from "./infrastructure/PostgresGuarantorRepository.js";

const repository = new PostgresGuarantorRepository(pool);
export const guarantorService = new GuarantorService(personService,
    new EstablishGuarantees(repository,auditLogService,personService));
