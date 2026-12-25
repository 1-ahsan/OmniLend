import EmployeeOperation, { login, requireState } from "./EmployeeOperation.js";
import SalaryPolicy from "../../../../organization-policies/domain/entities/SalaryPolicy.js";

export class CreateEmployee extends EmployeeOperation {
    async run(a, old, data, c) {
        const branchId = data.branchId ?? (a.owner ? null : a.branchId);
        const role = await this.assignment(a,branchId,data.designationId,c);
        const policy = await this.policies.validateSalary(a.tenantId,data.designationId,data.salary,c);
        const row = await this.repo.create(a,{...data,role,branchId},c);
        await this.employees.recordBranchAssignment(a,row,null,"created",c);
        await this.employees.recordEmploymentStatus(a,row,null,"created",c);
        await this.repo.recordChanges(a,null,row,policy,"created",c);
        const credentials = await this.provision(a,row,c);
        await this.events.record(a,"created",null,row,c);
        return {...row,...credentials};
    }
}

export class ListEmployees extends EmployeeOperation {
    async run(a,old,data,c) {
        requireState(a.owner || !data.branchId || data.branchId===a.branchId,"Branch access denied",403);
        return this.repo.list(a,data,c);
    }
}

export class GetEmployeeById extends EmployeeOperation {
    async run(a,row,data,c) { return this.details(a,row,c); }
}

export class GetEmployeeHistory extends EmployeeOperation {
    async run(a,row,data,c) {
        if (this.action==="transfers") requireState(a.owner,"Owner required",403);
        return this.repo.history(a,row,this.action,c);
    }
}

export class UpdateEmployee extends EmployeeOperation {
    async run(a,old,data,c) {
        requireState(!data.email || !login(old.role),"Login email cannot be changed here",400);
        if (data.joiningDate) data.joining_date=data.joiningDate;
        const row = await this.repo.update(a,old,data,c);
        await this.events.record(a,"updated",old,row,c);
        return row;
    }
}

export class ChangeEmployeeSalary extends EmployeeOperation {
    async run(a,old,{salary,reason},c) {
        requireState(old.employment_status!=="terminated" && old.designation_id,"Resolved employment required");
        requireState(SalaryPolicy.cents(salary)!==SalaryPolicy.cents(old.salary),"Salary unchanged");
        await this.employees.validateDesignation(a.tenantId,old.branch_id,old.role,old.designation_id,c);
        const policy = await this.policies.validateSalary(a.tenantId,old.designation_id,salary,c);
        const row = await this.repo.update(a,old,{salary},c);
        await this.repo.recordChanges(a,old,row,policy,reason,c);
        await this.events.record(a,"salary_changed",old,row,c);
        return row;
    }
}

export class ResetEmployeePassword extends EmployeeOperation {
    async run(a,row,data,c) {
        requireState(login(row.role),"No login account");
        return this.users.resetTemporaryPassword(a,row.id,c);
    }
}

class ChangeEmployment extends EmployeeOperation {
    async run(a,old,data,c) {
        const next = this.nextStatus;
        requireState(old.employment_status!=="terminated","Rehire required");
        this.employees.validateEmploymentStatus(a,old,next);
        if (next==="active") {
            await this.employees.validateDesignation(a.tenantId,old.branch_id,old.role,old.designation_id,c);
            await this.policies.validateSalary(a.tenantId,old.designation_id,old.salary,c);
            if (old.role==="manager") await this.policies.validateManagerCapacity(a.tenantId,old.branch_id,old.id,c);
        }
        if (next==="terminated") await this.cancel(a,old,c,null);
        const row = await this.repo.update(a,old,{employment_status:next,...(next==="terminated" &&
            {termination_reason:data.reason,terminated_by:a.id})},c);
        await this.employees.recordEmploymentStatus(a,row,old.employment_status,data.reason ?? this.action,c);
        let credentials = {};
        if (login(row.role)) {
            if (next==="active") credentials = await this.users.restoreEmployment(a,row,c);
            else await this.users.deactivateAccount(a,row.id,c);
        }
        await this.events.record(a,{active:"reactivated",inactive:"deactivated",terminated:"terminated"}[next],old,row,c);
        return {...row,...credentials};
    }
}

export class DeactivateEmployee extends ChangeEmployment {
    constructor(deps) {
        super(deps,"deactivate");
        this.nextStatus = "inactive";
    }
}
export class ReactivateEmployee extends ChangeEmployment {
    constructor(deps) {
        super(deps,"reactivate");
        this.nextStatus = "active";
    }
}
export class TerminateEmployee extends ChangeEmployment {
    constructor(deps) {
        super(deps,"terminate");
        this.nextStatus = "terminated";
    }
}

export class ChangeEmployeeDesignation extends EmployeeOperation {
    async run(a,old,data,c) {
        const rehire = this.action==="rehire";
        const resolve = this.action==="resolve-designation";
        if (resolve || rehire) requireState(a.owner,"Owner required",403);
        if (rehire) this.employees.validateEmploymentStatus(a,old,"active");
        requireState(rehire ? old.employment_status==="terminated" : resolve || old.employment_status==="active",
            "Invalid employment status");
        requireState(resolve ? !old.designation_id : rehire || old.designation_id,"Invalid designation transition");
        requireState(rehire || old.designation_id!==data.designationId,"Designation unchanged");
        const branch = rehire ? data.branchId : old.branch_id;
        if (rehire) requireState(branch,"Branch required",400);
        const active = rehire || old.employment_status==="active";
        const role = await this.assignment(a,branch,data.designationId,c,old.id,active);
        const changingLogin = old.role!==role && (login(role) || login(old.role));
        if (changingLogin) requireState(data.confirmAccountChange===true,"Confirm account change",400);
        requireState(!data.email || (login(role) && (changingLogin || rehire)),"Unexpected email",400);
        if (changingLogin && login(role)) requireState(data.email || old.email,"Login email required",400);
        const salary = data.salary ?? old.salary;
        if (SalaryPolicy.cents(salary)!==SalaryPolicy.cents(old.salary)) requireState(data.reason,"Reason required",400);
        const policy = resolve ? null : await this.policies.validateSalary(a.tenantId,data.designationId,salary,c);
        if (changingLogin && login(old.role)) await this.users.retireLogin(a,old.id,c);
        const row = await this.repo.update(a,old,{role,...(rehire && {branch_id:branch}),designation_id:data.designationId,salary,
            ...(data.email && {email:data.email}),...(rehire && {employment_status:"active",
                terminated_by:null,termination_reason:null})},c);
        const reason = data.reason ?? this.action;
        if (rehire) {
            await this.employees.recordBranchAssignment(a,row,old.branch_id,reason,c);
            await this.employees.recordEmploymentStatus(a,row,"terminated",reason,c);
        }
        await this.repo.recordChanges(a,old,row,policy,reason,c);
        const credentials = active && (changingLogin || rehire) ? await this.provision(a,row,c) : {};
        await this.events.record(a,rehire?"rehired":resolve?"designation_resolved":"designation_changed",old,row,c);
        if (old.salary!==row.salary) await this.events.record(a,"salary_changed",old,row,c);
        return {...await this.details(a,row,c),...credentials};
    }
}

export class ResolveDesignation extends ChangeEmployeeDesignation {
    constructor(deps) {
        super(deps,"resolve-designation");
    }
}
export class RehireEmployee extends ChangeEmployeeDesignation {
    constructor(deps) {
        super(deps,"rehire");
    }
}
