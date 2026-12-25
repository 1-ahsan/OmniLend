import BonusOperation from "./BonusOperation.js";
import { check } from "../../../domain/entities/Designation.js";
import { date } from "../../validators/CalendarValidator.js";
import { keys } from "../../validators/DesignationValidator.js";

export default class DiscontinueBonusPolicy extends BonusOperation {
    execute(user, policyId, body = {}) {
        return this.run(user, true, async (actor, client) => {
            keys(body, ["effectiveTo"]);
            const prior = await this.version(actor, policyId, client);
            const today = await this.service.getTenantBusinessDate(actor.tenantId, null, client);
            const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
            const end = body.effectiveTo === undefined
                ? (prior.effective_from > today ? prior.effective_from : tomorrow) : date(body.effectiveTo);
            check(end > today && end >= prior.effective_from, 409, "Cannot discontinue retroactively");
            await this.repository.close(actor, prior, end, true, client);
            const row = await this.version(actor, policyId, client);
            return this.record(actor, "discontinued", prior, row, client);
        });
    }
}
