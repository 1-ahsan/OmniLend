import BonusOperation from "./BonusOperation.js";
import { check } from "../../../domain/entities/Designation.js";
import { resetOptions } from "../../validators/PolicyValidator.js";

export default class ResetBonusPolicy extends BonusOperation {
    execute(user, policyId, body = {}) {
        return this.run(user, true, async (actor, client) => {
            const { scheduled, reason } = resetOptions(body);
            const selected = await this.version(actor, policyId, client);
            const today = await this.service.getTenantBusinessDate(actor.tenantId, null, client);
            const effectiveDate = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
            const policyKey = selected.policy_key;
            const result = { policyKey, effectiveDate, changed: false, cancelledPolicyIds: [] };
            if (selected.effective_to && selected.effective_to <= today) return result;
            check(selected.effective_from <= today || scheduled === "cancel", 409,
                "Select the current version or explicitly cancel scheduled versions");
            const family = await this.repository.read(actor, { policyKey }, client);
            for (const prior of family) {
                const future = prior.effective_from > today;
                if (future && scheduled === "preserve") continue;
                const end = future ? prior.effective_from : effectiveDate;
                if (prior.effective_to && prior.effective_to <= end) continue;
                await this.repository.resetVersion(actor, prior, end, client);
                const row = await this.version(actor, prior.id, client);
                await this.record(actor, "reset", prior, row, client, {
                    scheduled, reason, effectiveDate, cancelled: future
                });
                result.changed = true;
                if (future) result.cancelledPolicyIds.push(prior.id);
            }
            return result;
        });
    }
}
