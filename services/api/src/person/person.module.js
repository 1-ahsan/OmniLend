import { pool } from "../config/database.js";
import { PostgresUnitOfWork } from "../config/PostgresUnitOfWork.js";
import { auditLogService } from "../shared/audit-loging/index.js";
import { PostgresGuarantorRepository } from "../guarantor/infrastructure/PostgresGuarantorRepository.js";
import { PostgresCustomerRepository } from "../customer/infrastructure/PostgresCustomerRepository.js";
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

const repository = new PostgresPersonRepository(pool);
const customers = new PostgresCustomerRepository(pool);
export const personService = new PersonService({
    repository,customers,keys:() => new IdentityKeys(),unitOfWork:new PostgresUnitOfWork(pool),
    resolvePerson:new ResolvePerson(repository,auditLogService),lookupPerson:new LookupPerson(repository),
    searchPersons:new SearchPersons(repository),getPerson:new GetPersonById(repository,auditLogService),
    getRelationships:new GetPersonRelationships(repository,customers,new PostgresGuarantorRepository(pool))
});
export const personRoutes = createPersonRoutes(new PersonController(personService));
