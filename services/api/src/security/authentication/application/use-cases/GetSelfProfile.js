export class GetSelfProfile {
    constructor(repository) {
        this.repository = repository;
    }

    async execute(actor) {
        const manager = actor.accountType === "tenant_manager" && actor.role === "MANAGER";
        const operator = actor.accountType === "tenant_user" && actor.role === "DATA_OPERATOR";
        if ((!manager && !operator) || actor.mustChangePassword || !actor.tenantId || !actor.employeeId) {
            throw Object.assign(new Error("Employee access required"), { statusCode: 403 });
        }

        const profile = await this.repository.selfProfile(actor);
        if (!profile) throw Object.assign(new Error("Invalid session"), { statusCode: 401 });
        return profile;
    }
}
