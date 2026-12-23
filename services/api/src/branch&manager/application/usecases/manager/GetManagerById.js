export class GetManagerById {
    constructor(managerRepository) {
        this.managerRepository = managerRepository;
    }

    async execute(managerId, tenantId, client, detail = true) {
        const manager = await this.managerRepository.findById(managerId, tenantId, client, false, detail);
        if (!manager) {
            throw Object.assign(new Error("Manager not found."), { statusCode: 404 });
        }
        return manager;
    }

    mutationResponse(actor, managerId, issueCredentials = false) {
        return async (result, client) => {
            const manager = await this.execute(managerId ?? result.id, actor.tenantId, client, false);
            if (issueCredentials && actor.accountType === "tenant_owner" && result.temporaryPassword) {
                manager.temporaryPassword = result.temporaryPassword;
                manager.temporaryPasswordExpiresAt = result.temporaryPasswordExpiresAt;
                manager.mustChangePassword = result.mustChangePassword;
            }
            return manager;
        };
    }
}
