import CommercialOperation from "./CommercialOperation.js";
import { check } from "../../../domain/entities/Designation.js";
import { saleApprovalPolicy } from "../../../domain/entities/SaleApprovalPolicy.js";

export class GetSaleApprovalPolicy extends CommercialOperation {
    execute(user) {
        return this.run(user, false, (actor, client) => {
            check(actor.owner, 403, "Owner access required");
            return this.repository.current(actor.tenantId, client);
        });
    }
}

export class SetSaleApprovalPolicy extends CommercialOperation {
    execute(user, body) {
        return this.run(user, true, async (actor, client) => {
            const policy = saleApprovalPolicy(body);
            const previous = await this.repository.current(actor.tenantId, client);
            await this.repository.save(actor.tenantId, policy, client);
            const event = { tenantId: actor.tenantId, entityType: this.resource,
                entityId: actor.tenantId, metadata: { important: true } };
            const action = "sale-policy.updated";
            await this.audit.log({ ...event, action, userId: actor.id, oldValues: previous,
                newValues: policy }, client);
            await this.notifications.notify({ ...event, type: action, actorUserId: actor.id,
                recipientUserId: actor.id, title: "Sale approval policy updated",
                message: "Review the updated guarantor minimum and installment due day." }, client);
            return policy;
        });
    }
}
