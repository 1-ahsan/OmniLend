import BonusOperation from "./BonusOperation.js";
import { keys } from "../../validators/DesignationValidator.js";

export default class GetApplicableBonusPolicies extends BonusOperation {
    execute(user, designationId, query) {
        return this.run(user, false, (actor, client) => {
            keys(query, actor.owner ? ["at"] : []);
            return this.service.getApplicableBonusPolicies(actor.tenantId, designationId, query.at, client, actor);
        });
    }
}
