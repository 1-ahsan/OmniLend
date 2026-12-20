import PublishPolicy from "./PublishPolicy.js";
import { check } from "../../../domain/entities/Designation.js";
import { resetOptions } from "../../validators/PolicyValidator.js";

export default class RemoveBranchOverride extends PublishPolicy {
    execute(user, policyId, body = {}, legacy = false) {
        return this.run(user, true, async (actor, client) => {
            const { scheduled, reason } = resetOptions(body);
            const prior = await this.find(actor, policyId, client);
            const branch = prior.branch_id;
            check(!legacy || branch, 400, "Only a branch override can be removed");
            const at = await this.repository.now(client);
            const repeated = prior.reset_mode != null;
            check(!repeated || prior.reset_mode === scheduled, 409, "Reset already completed with different options");
            const cancelled = repeated ? [] : await this.repository.resetVersions(false, actor, prior, at, legacy ? null : scheduled, client);
            const result = await this.service.effectiveManagerLimit(actor.tenantId, branch, at, client);
            if (!repeated) {
                if (branch && result.configured) {
                    await this.service.checkManagerCount(actor.tenantId, branch, result.policy.max_active_managers, client);
                }
                await this.record(actor, branch, prior, null, at, client, legacy ? undefined : {
                    scheduled, reason, cancelledPolicyIds: cancelled, effectivePolicy: result.policy
                });
            }
            if (legacy) return result.configured ? result.policy : null;
            return { ...result, changed: !repeated, cancelledPolicyIds: cancelled };
        });
    }
}
