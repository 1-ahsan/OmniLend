import CommercialOperation from "./CommercialOperation.js";
import { commercialPolicy } from "../../../domain/entities/CommercialPolicy.js";
import { id } from "../../validators/DesignationValidator.js";
import { check } from "../../../../../shared/validation/references.js";

export default class PublishCommercialPolicy extends CommercialOperation {
    execute(user, body, expectedId) {
        return this.run(user, true, async (actor, client) => {
            const data = commercialPolicy(this.resource, body);
            const previous = await this.repository.current(actor.tenantId, client);
            const expected = expectedId === undefined ? undefined : id(expectedId);
            check(previous?.id === expected, 409, "Policy changed. Reload the effective policy.");
            const policy = await this.repository.publish(actor, previous, data, client);
            check(policy, 409, "Policy changed. Reload the effective policy.");
            const event = { tenantId: actor.tenantId, entityType: this.resource, entityId: policy.id };
            const action = this.resource + (previous ? ".updated" : ".created");
            const metadata = { important: true, effectiveFrom: policy.effectiveFrom };
            await this.audit.log({ ...event, userId: actor.id, action, oldValues: previous,
                newValues: policy, metadata }, client);
            await this.notifications.notify({ ...event, actorUserId: actor.id, recipientUserId: actor.id,
                type: action, title: "Commercial policy published",
                message: "Review the updated " + this.resource + " policy.", metadata: { important: true } }, client);
            return policy;
        });
    }
}
