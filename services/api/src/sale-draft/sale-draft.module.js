import { participationLimitService } from "../organization-policies/index.js";
import { pool } from "../config/database.js";
import { PostgresUnitOfWork } from "../config/PostgresUnitOfWork.js";
import { personService } from "../person/person.module.js";
import { PostgresPersonRepository } from "../person/infrastructure/PostgresPersonRepository.js";
import AuditLogService from "../shared/audit-loging/AuditLogService.js";
import CreateAuditLog from "../shared/audit-loging/application/usecases/CreateAuditLog.js";
import { DraftKeys } from "./infrastructure/DraftKeys.js";
import { DraftAuditRepository,PostgresSaleDraftRepository } from "./infrastructure/PostgresSaleDraftRepository.js";
import { DraftParticipation } from "./application/DraftParticipation.js";
import { DraftParticipants } from "./application/DraftParticipants.js";
import { ReadSaleDraft } from "./application/ReadSaleDraft.js";
import { WriteSaleDraft } from "./application/WriteSaleDraft.js";
import { SaleDraftService } from "./application/SaleDraftService.js";
import { SaleDraftController,createSaleDraftRoutes } from "./presentation/sale-draft-routes.js";

const people = new PostgresPersonRepository(pool);
const participants = new DraftParticipants(people);
const audit = new AuditLogService(new CreateAuditLog(new DraftAuditRepository()));
const repository = (actor, client) => new PostgresSaleDraftRepository(actor, client);
const participation = new DraftParticipation(
    participationLimitService.getEffectiveLimits.bind(participationLimitService), repository
);
const service = new SaleDraftService({
    personService,people,unitOfWork:new PostgresUnitOfWork(pool),keys:() => new DraftKeys(),
    repository,
    read:new ReadSaleDraft(participants,audit),write:new WriteSaleDraft(participants,audit,participation)
});
export const assertApprovalAllowed = participation.assertApprovalAllowed.bind(participation);
export const discardBranchDrafts = service.discardBranchDrafts.bind(service);
export const saleDraftRoutes = createSaleDraftRoutes(new SaleDraftController(service));
