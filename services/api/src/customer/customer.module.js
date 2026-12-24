import { pool } from "../config/database.js";
import { auditLogService } from "../shared/audit-loging/index.js";
import { personService } from "../person/person.module.js";
import { PostgresCustomerRepository } from "./infrastructure/PostgresCustomerRepository.js";
import { CustomerService } from "./application/services/CustomerService.js";
import { EstablishCustomer } from "./application/usecases/EstablishCustomer.js";
import { GetCustomerById } from "./application/usecases/GetCustomerById.js";
import { CustomerController } from "./presentation/CustomerController.js";
import { createCustomerRoutes } from "./presentation/customer-routes.js";

const repository = new PostgresCustomerRepository(pool);
export const customerService = new CustomerService(personService,new GetCustomerById(repository,personService),
    new EstablishCustomer(repository,auditLogService));
export const customerRoutes = createCustomerRoutes(new CustomerController(customerService));
