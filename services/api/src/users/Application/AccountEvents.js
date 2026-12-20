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
        await this.audit.log({ ...event, action: type, branchId, userId: actor.id, oldValues, newValues,
            metadata: { important: true } }, client);
        if (!notify) return;
        const recipientUserIds = await this.repository.ownerIds(tenantId, client);
        if (recipientUserIds.length) {
            await this.notifications.notifyMany({ ...event, recipientUserIds, actorUserId: actor.id, type,
                title: "Manager account update", message: "Manager account " + action.replaceAll("_", " ") + ".",
                metadata: { important: true } }, client);
        }
    }
}
