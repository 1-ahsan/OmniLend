import PublishPolicy from "./PublishPolicy.js";
import { check } from "../../../domain/entities/Designation.js";

export default class RemoveBranchOverride extends PublishPolicy {
    execute(user, policyId) {
        return this.run(user, true, async (actor, client) => {
            const prior = await this.find(actor, policyId, client);
            check(prior.branch_id, 400, "Only a branch override can be removed");
            const inherited = await this.repository.limit(actor.tenantId, null, client);
            if (inherited) {
                await this.service.checkManagerCount(actor.tenantId, prior.branch_id, inherited.max_active_managers, client);
            }
            const at = await this.repository.now(client);
            await this.repository.close(false, actor.tenantId, prior.id, at, client);
            await this.record(actor, prior.branch_id, prior, null, at, client);
            return inherited;
        });
    }
}
