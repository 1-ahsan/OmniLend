import Employee from "../../domain/entities/Employee.js";

export default class EmployeeService {
    constructor(repository, policies) {
        this.repository = repository;
        this.policies = policies;
    }

    async getEmployee(actor, employeeId, client, lock = false) {
        Employee.require(actor?.tenantId && !actor.mustChangePassword, "Access denied", 403);
        if (lock) await this.policies.lockTenant(actor.tenantId, client);
        const row = await this.repository.find(actor, employeeId, client, lock);
        Employee.require(row, "Employee not found", 404);
        return row;
    }

    async validateDesignation(tenantId, branchId, role, designationId, client) {
        const designation = await this.policies.validateDesignation(tenantId, branchId, designationId, client);
        Employee.validateAssignment(role, branchId, designation);
        return designation;
    }

    async managerDesignation(tenantId, branchId, client) {
        const designation = await this.policies.resolveSystemDesignation(tenantId, "BRANCH_MANAGER", client);
        Employee.validateAssignment("manager", branchId, designation);
        return designation.id;
    }

    async managerForUpdate(actor, managerId, client) {
        Employee.require(actor.accountType === "tenant_owner", "Owner required", 403);
        const row = await this.getEmployee(actor, managerId, client, true);
        Employee.require(row.role === "manager", "Manager not found", 404);
        const expected = await this.managerDesignation(actor.tenantId, row.branch_id, client);
        Employee.require(row.designation_id === expected, "Manager designation mismatch");
        return row;
    }

    validateEmploymentStatus(actor, employee, next) {
        const owner = actor.accountType === "tenant_owner";
        const manager = actor.accountType === "tenant_manager" && actor.branchId
            && employee.branch_id === actor.branchId && employee.role !== "manager";
        Employee.require(employee.tenant_id === actor.tenantId && (owner || manager), "Access denied", 403);
        employee.validateStatus(next, actor);
    }

    async currentForHistory(actor, row, client) {
        Employee.require(client && actor.tenantId === row.tenant_id, "Invalid history scope", 403);
        const current = await this.getEmployee(actor, row.id, client, true);
        Employee.require(current.branch_id === row.branch_id && current.employment_status === row.employment_status,
            "History must match current employee state");
        return current;
    }

    async recordEmploymentStatus(actor, row, previous, reason, client) {
        const current = await this.currentForHistory(actor, row, client);
        if (previous === "terminated") Employee.require(actor.accountType === "tenant_owner", "Owner required", 403);
        await this.repository.recordStatus(actor, current, previous, reason, client);
    }

    async recordBranchAssignment(actor, row, previous, reason, client, effectiveAt) {
        Employee.require(client && actor.tenantId === row.tenant_id && (actor.accountType === "tenant_owner"
            || (previous === null && row.branch_id === actor.branchId && row.role !== "manager")),
            "Owner required", 403);
        if (previous === row.branch_id) return;
        const current = await this.currentForHistory(actor, row, client);
        await this.repository.changeBranch(actor, current, previous, reason, client, effectiveAt);
    }
}
