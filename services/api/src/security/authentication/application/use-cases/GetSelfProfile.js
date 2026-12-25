export class GetSelfProfile {
    constructor(repository, authorizationService) {
        this.authorizationService = authorizationService;
        this.repository = repository;
    }

    async execute(actor) {
        const { id, tenantId, accountType, role, mustChangePassword } = actor;
        const owner = accountType === "tenant_owner" && role === "OWNER" && tenantId;
        const admin = accountType === "platform_admin" && role === "SUPER_ADMIN" && tenantId === null;
        if (!mustChangePassword && (owner || admin)) {
            return {
                id, tenantId, accountType, role,
                permissions: await this.authorizationService.getEffectivePermissions(id)
            };
        }

        const manager = actor.accountType === "tenant_manager" && actor.role === "MANAGER";
        const operator = actor.accountType === "tenant_user" && actor.role === "DATA_OPERATOR";
        if ((!manager && !operator) || actor.mustChangePassword || !actor.tenantId || !actor.employeeId) {
            throw Object.assign(new Error("Employee access required"), { statusCode: 403 });
        }

        const profile = await this.repository.selfProfile(actor);
        if (!profile) throw Object.assign(new Error("Invalid session"), { statusCode: 401 });
        return { ...profile, permissions: await this.authorizationService.getEffectivePermissions(id) };
    }
}
