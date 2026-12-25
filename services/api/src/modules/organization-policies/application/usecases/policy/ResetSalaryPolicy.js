import PublishPolicy from "./PublishPolicy.js";
import { resetOptions } from "../../validators/PolicyValidator.js";
import { check } from "../../../domain/entities/Designation.js";

export default class ResetSalaryPolicy extends PublishPolicy {
    execute(user, policyId, body = {}) {
        return this.run(user, true, async (actor, client) => {
            const { scheduled, reason } = resetOptions(body);
            const prior = await this.find(actor, policyId, client);
            const at = await this.repository.now(client);
            const repeated = prior.reset_mode != null;
            check(!repeated || prior.reset_mode === scheduled, 409, "Reset already completed with different options");
            const cancelled = repeated ? [] : await this.repository.resetSalary(actor, prior, at, scheduled, client);
            const result = await this.service.effectiveSalary(actor.tenantId, prior.designation_id, at, client);
            if (!repeated) {
                await this.record(actor, prior.designation_branch, prior, null, at, client, {
                    scheduled, cancelledPolicyIds: cancelled, reason, effectivePolicy: result.policy
                });
            }
            return { ...result, changed: !repeated, cancelledPolicyIds: cancelled };
        });
    }
}
