import { pool } from "../../../config/database.js";
import { organizationPolicyService } from "../../organization-policies/index.js";
import EmployeeService from "./application/services/EmployeeService.js";
import PostgresEmployeeRepository from "./infrastructure/repositories/PostgresEmployeeRepository.js";

import { PostgresUnitOfWork } from "../../../config/PostgresUnitOfWork.js";
import { userService } from "../../../system-foundations/users/index.js";
import { authorizationService } from "../../../system-foundations/authorization/index.js";
import { notificationService } from "../../../shared/notifications/index.js";
import { auditLogService } from "../../../shared/audit-logging/index.js";
import PostgresTransferRepository from "./infrastructure/repositories/PostgresTransferRepository.js";
import EmployeeEvents from "./application/services/EmployeeEvents.js";
import * as Staff from "./application/usecases/EmployeeOperations.js";
import { ScheduleTransfer, CancelTransfer, AssignManagerBranch, ProcessTransfers } from "./application/usecases/Transfers.js";
import EmployeeController from "./presentation/controllers/EmployeeController.js";
import { createEmployeeRouter } from "./presentation/routers/employeeRouter.js";

const repo = new PostgresEmployeeRepository(pool);

export async function ownerRecipientIds(tenantId, client) {
    if (typeof client?.query !== "function" || client.getTransactionStatus?.() !== "T") {
        throw new Error("ownerRecipientIds requires an active transaction");
    }
    return repo.recipients(tenantId, [], client);
}

export const employeeService = new EmployeeService(repo, organizationPolicyService);
const deps = {
    authorizationService,
    repo, employees:employeeService, users:userService, policies:organizationPolicyService,
    transfers:new PostgresTransferRepository(pool), uow:new PostgresUnitOfWork(pool),
    events:new EmployeeEvents(repo,auditLogService,notificationService)
};
export const employeeOperations = {
    create:new Staff.CreateEmployee(deps,"create"),
    view:new Staff.GetEmployeeById(deps,"view"),
    list:new Staff.ListEmployees(deps,"list","view"),
    update:new Staff.UpdateEmployee(deps,"update"),
    deactivate:new Staff.DeactivateEmployee(deps),
    reactivate:new Staff.ReactivateEmployee(deps),
    terminate:new Staff.TerminateEmployee(deps),
    rehire:new Staff.RehireEmployee(deps),
    designation:new Staff.ChangeEmployeeDesignation(deps,"designation"),
    "resolve-designation":new Staff.ResolveDesignation(deps),
    salary:new Staff.ChangeEmployeeSalary(deps,"salary"),
    "reset-password":new Staff.ResetEmployeePassword(deps,"reset-password"),
    "assign-branch":new AssignManagerBranch(deps,"assign-branch","transfer"),
    schedule:new ScheduleTransfer(deps,"schedule","transfer"),
    cancel:new CancelTransfer(deps,"cancel","transfer"),
    transfers:new Staff.GetEmployeeHistory(deps,"transfers","transfer")
};
for (const kind of ["history","salary-history","branch-history","designation-history"])
    employeeOperations[kind]=new Staff.GetEmployeeHistory(deps,kind,"history");

export const transferProcessor = new ProcessTransfers(deps,"process","transfer");
export const employeeRouter = createEmployeeRouter(new EmployeeController(employeeOperations),employeeOperations);
