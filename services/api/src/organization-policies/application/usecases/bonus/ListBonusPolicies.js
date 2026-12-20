import BonusOperation from "./BonusOperation.js";
import { bonusFilters } from "../../validators/BonusValidator.js";

export default class ListBonusPolicies extends BonusOperation {
    execute(user, query) {
        return this.run(user, false, async (actor, client) => {
            const today = await this.service.getTenantBusinessDate(actor.tenantId, null, client);
            const filters = bonusFilters(query, actor, today);
            if (filters.designationId) await this.designations.find(actor, filters.designationId, client);
            const items = await this.repository.read(actor, filters, client);
            return { items, page: filters.page, limit: filters.limit };
        });
    }
}
