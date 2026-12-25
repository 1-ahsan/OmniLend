import PolicyOperation from "./PolicyOperation.js";
import { options } from "../../validators/PolicyValidator.js";
import { check } from "../../../domain/entities/Designation.js";

export default class ListPolicies extends PolicyOperation {
    execute(user, query) {
        return this.run(user, false, async (actor, client) => {
            const filters = options(this.salary, query, actor.owner);
            if (filters.scopeId && !actor.owner) {
                if (this.salary) await this.designations.find(actor, filters.scopeId, client);
                else check(actor.branchId === filters.scopeId, 403, "Branch unavailable");
            }
            const items = await this.repository.read(this.salary, actor, filters, client);
            return { items, page: filters.page, limit: filters.limit };
        });
    }
}
