export default class Employee {
    constructor(row) {
        Object.assign(this, row);
    }

    static require(condition, message, statusCode = 409) {
        if (!condition) throw Object.assign(new Error(message), { statusCode });
    }

    static validateAssignment(role, branchId, designation) {
        this.require(branchId || role === "manager", "Branch required", 400);
        this.require(designation.is_active && (!designation.branch_id || designation.branch_id === branchId),
            "Designation unavailable in this branch");
        const loginCode = role === "manager" ? "BRANCH_MANAGER" : role === "operator" ? "DATA_OPERATOR" : null;
        this.require(loginCode
            ? designation.is_login_eligible && designation.system_code === loginCode
            : ["agent", "other"].includes(role) && !designation.is_login_eligible,
        "Employee role and designation do not match");
    }

    validateStatus(next, actor) {
        const allowed = {
            active: ["inactive", "terminated"],
            inactive: ["active", "terminated"],
            terminated: actor.accountType === "tenant_owner" ? ["active"] : []
        };
        Employee.require(allowed[this.employment_status]?.includes(next), "Invalid employment transition");
    }
}
