import CommercialOperation from "./CommercialOperation.js";
import { pagination } from "../../validators/ParticipationLimitValidator.js";

export default class ListCommercialPolicies extends CommercialOperation {
    execute(user, query) {
        return this.run(user, false, async (actor, client) => {
            const { page, limit } = pagination(query);
            return { items: await this.repository.history(actor.tenantId, page, limit, client), page, limit };
        });
    }
}
