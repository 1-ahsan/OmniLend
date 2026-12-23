export default class AccountEvents {
    constructor(repository, audit, notifications) {
        this.repository = repository;
        this.audit = audit;
        this.notifications = notifications;
    }

    async record(actor, accountId, action, branchId, oldValues, newValues, client, notify = false) {
        const tenantId = actor.tenantId;
        const event = { tenantId, entityType: tenantId ? "user_account" : "platform_account", entityId: accountId };
        const type = "account." + action;
        const audit = await this.audit.log({ ...event, action: type, branchId, userId: actor.id, oldValues, newValues,
            metadata: { important: true } }, client);
        const operatorReset = action === "password_reset" && newValues?.role === "DATA_OPERATOR";
        if (!notify && !operatorReset) return;
        const recipientUserIds = await this.repository.ownerIds(tenantId, client);
        if (recipientUserIds.length) {
            await this.notifications.notifyMany({ ...event, recipientUserIds, actorUserId: actor.id, type,
                ...(operatorReset ? {
                    title: "Data Operator password reset",
                    message: `User ${actor.id} reset the password for operator ${newValues.employeeId} at branch ${branchId}.`,
                    deduplicationKey: "operator-reset-" + audit.id
                } : {
                    title: "Manager account update",
                    message: "Manager account " + action.replaceAll("_", " ") + "."
                }),
                metadata: { important: true } }, client);
        }
    }
}
