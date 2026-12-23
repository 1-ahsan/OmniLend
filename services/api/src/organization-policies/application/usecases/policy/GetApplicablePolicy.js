import PolicyOperation from "./PolicyOperation.js";
import { id, keys } from "../../validators/DesignationValidator.js";
import { instant } from "../../validators/PolicyValidator.js";
import { check } from "../../../domain/entities/Designation.js";

export default class GetApplicablePolicy extends PolicyOperation {
    execute(user, scope, query) {
        return this.run(user, false, async (actor, client) => {
            keys(query, this.salary && actor.owner ? ["at"] : []);
            const target = id(scope);
            if (this.salary) {
                await this.designations.find(actor, target, client);
                return this.service.getApplicableSalaryPolicy(actor.tenantId, target, instant(query.at), client);
            }
            check(actor.owner || actor.branchId === target, 403, "Branch unavailable");
            return this.service.getApplicableManagerLimit(actor.tenantId, target, client);
        });
    }
}
