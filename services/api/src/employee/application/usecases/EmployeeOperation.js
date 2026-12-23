import Employee from "../../domain/entities/Employee.js";
import { validate } from "../validators/EmployeeValidator.js";
import { id } from "../../../organization-policies/application/validators/DesignationValidator.js";

export const login = role => ["operator","manager"].includes(role);
export const requireState = Employee.require;

export default class EmployeeOperation {
    constructor(dependencies, action, permission = action) {
        Object.assign(this,dependencies,{action,permission});
    }

    async execute(user, employeeId, input = {}, transferId, legacy = false, project) {
        requireState(user?.tenantId && !user.mustChangePassword,"Access denied",403);
        const data = validate(this.action,input,legacy);
        return this.uow.execute(async c => {
            const write = !["view","history"].includes(this.permission) && this.action!=="transfers";
            if (write) await this.policies.lockTenant(user.tenantId,c);
            const a = await this.repo.actor(user,this.permission,c);
            if (legacy) await this.policies.authorizeManagerWrite(a,this.action,c);
            const row = ["create","list"].includes(this.action) ? null :
                legacy ? await this.employees.managerForUpdate(a,id(employeeId),c)
                    : await this.employees.getEmployee(a,id(employeeId),c,write);
            if (legacy && !row) data.designationId = await this.employees.managerDesignation(a.tenantId,data.branchId,c);
            const result = await this.run(a,row,data,c,transferId && id(transferId));
            return project ? project(result, c) : result;
        }).catch(error => {
            if (error.code==="23505") throw Object.assign(new Error("Duplicate employee, account or pending transfer"),{statusCode:409});
            throw error;
        });
    }

    async assignment(a, branch, designation, c, employeeId, active = true) {
        requireState(a.owner || (branch && branch===a.branchId),"Branch access denied",403);
        const d = await this.policies.validateDesignation(a.tenantId,branch,designation,c);
        const role = ({ BRANCH_MANAGER:"manager", DATA_OPERATOR:"operator", SALES_AGENT:"agent",
            RECOVERY_AGENT:"agent" })[d.system_code] ?? "other";
        Employee.validateAssignment(role,branch,d);
        if (role==="manager") {
            requireState(a.owner,"Owner required",403);
            if (active) await this.policies.validateManagerCapacity(a.tenantId,branch,employeeId,c);
        }
        return role;
    }

    async details(a,row,c) {
        return {...row,salary_violation:row.designation_id
            ? await this.policies.salaryViolation(a.tenantId,row.designation_id,row.salary,c) : "unresolved"};
    }

    async provision(a,row,c) {
        if (!login(row.role)) return {};
        requireState(row.email,"Login email required",400);
        return this.users.createEmployeeAccount(a,row.id,row.email,c);
    }

    async cancel(a,row,c,transferId) {
        const transfer = await this.transfers.cancel(a,row.id,transferId,c);
        if (transfer) await this.events.record(a,"transfer_cancelled",row,row,c,transfer);
        return transfer;
    }
}
