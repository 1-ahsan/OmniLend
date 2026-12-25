import BonusOperation from "./BonusOperation.js";
import { keys } from "../../validators/DesignationValidator.js";

export default class GetApplicableBonusPolicies extends BonusOperation {
    effective(user, query) {
        return this.run(user, false, (actor, client) => {
            keys(query, actor.owner ? ["designationId", "at"] : ["designationId"]);
            return this.service.effectiveBonus(actor.tenantId, query.designationId, query.at, client, actor);
        });
    }

    execute(user, designationId, query) {
        return this.run(user, false, (actor, client) => {
            keys(query, actor.owner ? ["at"] : []);
            return this.service.getApplicableBonusPolicies(actor.tenantId, designationId, query.at, client, actor);
        });
    }
}
