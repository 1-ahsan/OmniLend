import { pool } from "../../../config/database.js";
import { authorizationService } from "../../../system-foundations/authorization/index.js";
import { PostgresUnitOfWork } from "../../../config/PostgresUnitOfWork.js";
import { auditLogService,hasVersionedEvent } from "../../../shared/audit-logging/index.js";
import { createGuarantorRelationships } from "../guarantor/guarantor-relationships.js";
import { customerRelationships } from "../customer/customer-relationships.js";
import { PostgresPersonRepository } from "./infrastructure/PostgresPersonRepository.js";
import { IdentityKeys } from "./infrastructure/IdentityKeys.js";
import { PersonService } from "./application/services/PersonService.js";
import { ResolvePerson } from "./application/usecases/ResolvePerson.js";
import { LookupPerson } from "./application/usecases/LookupPerson.js";
import { SearchPersons } from "./application/usecases/SearchPersons.js";
import { GetPersonById } from "./application/usecases/GetPersonById.js";
import { GetPersonRelationships } from "./application/usecases/GetPersonRelationships.js";
import { PersonController } from "./presentation/PersonController.js";
import { createPersonRoutes } from "./presentation/person-routes.js";

import { PersonCorrectionService } from "./application/services/PersonCorrectionService.js";
import { CorrectionKeys } from "./infrastructure/CorrectionKeys.js";
import { PostgresPersonCorrectionRepository } from "./infrastructure/PostgresPersonCorrectionRepository.js";
import { PersonCorrectionController } from "./presentation/PersonCorrectionController.js";
import { createPersonCorrectionRoutes } from "./presentation/person-correction-routes.js";
import { GetCorrectionPreparationProfile } from "./application/usecases/corrections/GetCorrectionPreparationProfile.js";
import { CreatePersonCorrection } from "./application/usecases/corrections/CreatePersonCorrection.js";
import { GetPersonCorrection } from "./application/usecases/corrections/GetPersonCorrection.js";
import { ListPersonCorrections } from "./application/usecases/corrections/ListPersonCorrections.js";
import { UpdatePersonCorrection } from "./application/usecases/corrections/UpdatePersonCorrection.js";
import { WithdrawBranchCorrections } from "./application/usecases/corrections/WithdrawBranchCorrections.js";
import { WithdrawPersonCorrection } from "./application/usecases/corrections/WithdrawPersonCorrection.js";
import { ApprovePersonCorrection } from "./application/usecases/corrections/ApprovePersonCorrection.js";
import { RejectPersonCorrection } from "./application/usecases/corrections/RejectPersonCorrection.js";
import { GetPersonCorrectionStatus } from "./application/usecases/corrections/GetPersonCorrectionStatus.js";
import { AssertSaleApprovalEligible } from "./application/usecases/corrections/AssertSaleApprovalEligible.js";

const unitOfWork = new PostgresUnitOfWork(pool);
const repository = new PostgresPersonRepository(pool);
const guarantorRelationships = createGuarantorRelationships(repository.allowed.bind(repository));
export const personService = new PersonService({
    authorizationService,
    repository,establishmentBranch:customerRelationships.establishmentBranch,keys:() => new IdentityKeys(),unitOfWork,
    resolvePerson:new ResolvePerson(repository,auditLogService),lookupPerson:new LookupPerson(repository),
    searchPersons:new SearchPersons(repository),getPerson:new GetPersonById(repository,auditLogService),
    getRelationships:new GetPersonRelationships(repository,customerRelationships.summary,guarantorRelationships.summary)
});

export const personCorrectionService = new PersonCorrectionService({
    personService,people:repository,unitOfWork,audit:auditLogService,
    keys:() => new CorrectionKeys(),
    repository:(actor,client) => new PostgresPersonCorrectionRepository(actor,client),
    branchWithdrawal:new WithdrawBranchCorrections(repository,auditLogService),
    eligibility:new AssertSaleApprovalEligible(repository),
    operations:{
        prepare_sensitive:new GetCorrectionPreparationProfile(auditLogService),
        create:new CreatePersonCorrection(),
        get:new GetPersonCorrection(),
        list:new ListPersonCorrections(),
        update:new UpdatePersonCorrection(),
        withdraw:new WithdrawPersonCorrection(),
        approve:new ApprovePersonCorrection(hasVersionedEvent),
        reject:new RejectPersonCorrection(),
        status:new GetPersonCorrectionStatus()
    }
});
const corrections = new PersonCorrectionController(personCorrectionService);
export const personCorrectionRoutes = createPersonCorrectionRoutes(corrections);
export const personRoutes = createPersonRoutes(new PersonController(personService),corrections);
