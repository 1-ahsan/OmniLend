export function check(condition, statusCode, message) {
    if (!condition) throw Object.assign(new Error(message), { statusCode });
}

const permissions = {
    created: "branch:create",
    updated: "branch:update",
    activated: "branch:update",
    deactivated: "branch:update",
    deleted: "branch:delete"
};

export default class BranchMutation {
    constructor(dependencies) {
        Object.assign(this, dependencies);
    }

    async mutate(actor, id, action, change, reason) {
        if (reason !== undefined) {
            check(typeof reason === "string" && reason.trim() && reason.trim().length <= 500 &&
                !reason.includes("\0"), 400, "Reason must contain 1 to 500 characters");
            reason = reason.trim();
        }
        const { tenantId, id: userId } = actor;
        return this.unitOfWork.execute(async client => {
            const tenant = await this.lockTenantForUpdate(tenantId, client);
            await this.authorizationService.authorizeWrite(actor, permissions[action], client);
            check(actor.accountType === "tenant_owner", 403, "Branch management access denied");
            const oldValues = id ? await this.branchRepository.lockBranch(id, tenantId, client) : null;
            check(!id || oldValues, 404, "Branch not found");
            const metadata = {};
            const newValues = await change(client, oldValues, tenant, metadata);
            check(newValues, 404, "Branch not found");
            if (newValues === oldValues) return oldValues;

            const event = { tenantId, entityType: "branch", entityId: newValues.id };
            const important = action !== "updated";
            const type = "branch." + action;
            await this.audit.log({
                ...event, userId, branchId: newValues.id, action: type, oldValues, newValues,
                metadata: { important, ...metadata, ...(reason && { reason }) }
            }, client);
            if (important) {
                const recipientUserIds = await this.ownerRecipientIds(tenantId, client);
                if (recipientUserIds.length) await this.notifications.notifyMany({
                    ...event, recipientUserIds, actorUserId: userId, type, title: "Branch update",
                    message: "Branch " + action + ".", metadata: { important }
                }, client);
            }
            return newValues;
        });
    }
}
