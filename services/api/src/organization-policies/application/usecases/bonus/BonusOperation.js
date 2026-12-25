import PolicyOperation from "../policy/PolicyOperation.js";
import { check } from "../../../domain/entities/Designation.js";
import { id } from "../../validators/DesignationValidator.js";

export default class BonusOperation extends PolicyOperation {
    constructor(dependencies) {
        super("bonus-policy", dependencies);
    }

    async version(actor, policyId, client) {
        const day = await this.service.getTenantBusinessDate(actor.tenantId, null, client);
        const [row] = await this.repository.read(actor, {
            policyId: id(policyId), day, active: actor.owner ? null : true
        }, client);
        check(row, 404, "Bonus policy not found");
        return row;
    }

    async record(actor, action, previous, row, client, details = {}) {
        const event = { tenantId: actor.tenantId, entityType: "bonus-policy", entityId: row.id };
        const type = "bonus-policy." + action;
        await this.audit.log({ ...event, userId: actor.id, action: type, oldValues: previous, newValues: row,
            metadata: { important: true, policyKey: row.policy_key,
                effectiveFrom: row.effective_from, effectiveTo: row.effective_to, ...details } }, client);
        const affected = [...new Set([...row.designation_ids, ...(previous?.designation_ids ?? [])])];
        const recipientUserIds = await this.repository.recipients(actor.tenantId, affected, client);
        if (action === "reset") {
            recipientUserIds.push(...await this.designations.owners(actor.tenantId, client));
        }
        if (recipientUserIds.length) {
            await this.notifications.notifyMany({ ...event, type, actorUserId: actor.id, recipientUserIds,
                title: "Bonus policy " + action, message: "Review the bonus policies applicable to your branch.",
                metadata: { important: true } }, client);
        }
        return row;
    }
}
