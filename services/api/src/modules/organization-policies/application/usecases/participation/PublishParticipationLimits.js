import ParticipationOperation from "./ParticipationOperation.js";
import { limits } from "../../validators/ParticipationLimitValidator.js";
import { id } from "../../validators/DesignationValidator.js";

function stale() {
    throw Object.assign(new Error("Participation policy changed"), {
        statusCode: 409, code: "STALE_PARTICIPATION_POLICY"
    });
}

export default class PublishParticipationLimits extends ParticipationOperation {
    execute(user, body, expectedId) {
        return this.run(user, true, async (actor, client) => {
            const data = limits(body);
            const previous = await this.repository.current(actor.tenantId, client);
            if ((expectedId === undefined ? undefined : id(expectedId)) !== previous?.id) stale();
            const policy = await this.repository.publish(actor, previous, data, client);
            if (!policy) stale();
            const operation = !previous ? "created" : Object.values(data).every(v => v === null) ? "reset" : "updated";
            const action = "participation-limit." + operation;
            const event = { tenantId: actor.tenantId, entityType: "participation-limit", entityId: policy.id };
            await this.audit.log({ ...event, userId: actor.id, action, oldValues: previous ?? null,
                newValues: policy, metadata: { important: true, effectiveFrom: policy.effectiveFrom } }, client);
            const recipientUserIds = await this.repository.recipients(actor.tenantId, client);
            if (recipientUserIds.length) await this.notifications.notifyMany({
                ...event, actorUserId: actor.id, recipientUserIds, type: action,
                title: "Participation limits changed", message: "Review the current participation policy.",
                metadata: { important: true }
            }, client);
            return policy;
        });
    }
}
