import BonusOperation from "./BonusOperation.js";
import { check } from "../../../domain/entities/Designation.js";

export default class PublishBonusPolicy extends BonusOperation {
    execute(user, body, policyId) {
        return this.run(user, true, async (actor, client) => {
            const prior = policyId ? await this.version(actor, policyId, client) : null;
            const data = await this.service.validateBonusPolicy(actor.tenantId, body, client);
            const today = await this.service.getTenantBusinessDate(actor.tenantId, null, client);
            check(data.effectiveFrom >= today, 409, "Cannot backdate a bonus policy");
            if (prior) {
                check(Boolean(prior.automatic) === Boolean(data.automatic)
                    && (!prior.automatic || prior.bonus_type === data.bonusType), 409, "Cannot change automatic scope");
                check(data.effectiveFrom > today && data.effectiveFrom > prior.effective_from,
                    409, "Updates must begin after today and the previous start");
                check(!prior.discontinued_at, 409, "Policy already discontinued");
                if (prior.effective_to !== data.effectiveFrom) {
                    if (body.effectiveTo === undefined) data.effectiveTo = prior.effective_to;
                    await this.repository.close(actor, prior, data.effectiveFrom, false, client);
                }
            }
            const row = await this.repository.insert(actor, data, prior?.policy_key, client);
            return this.record(actor, prior ? "updated" : "created", prior, row, client);
        });
    }
}
