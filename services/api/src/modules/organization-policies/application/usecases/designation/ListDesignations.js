import DesignationOperation from "./DesignationOperation.js";
import { check } from "../../../domain/entities/Designation.js";
import { filters } from "../../validators/DesignationValidator.js";

export default class ListDesignations extends DesignationOperation {
    async execute(user, query) {
        const options = filters(query);
        return this.run(user, "view", async (actor, client) => {
            check(actor.owner || !options.branchId || options.branchId === actor.branchId, 403, "Branch unavailable");
            const items = await this.repository.list(actor, options, client);
            return { items, page: options.page, limit: options.limit };
        });
    }
}
