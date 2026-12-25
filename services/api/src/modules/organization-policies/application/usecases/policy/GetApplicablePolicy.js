import PolicyOperation from "./PolicyOperation.js";
import { id, keys } from "../../validators/DesignationValidator.js";
import { instant } from "../../validators/PolicyValidator.js";
import { check } from "../../../domain/entities/Designation.js";

export default class GetApplicablePolicy extends PolicyOperation {
    effective(user, query) {
        return this.run(user, false, async (actor, client) => {
            if (!this.salary) {
                keys(query, actor.owner ? ["branchId", "at"] : ["branchId"]);
                const branch = query.branchId === undefined ? actor.branchId : id(query.branchId);
                check(actor.owner || branch === actor.branchId, 403, "Branch unavailable");
                return this.service.effectiveManagerLimit(actor.tenantId, branch, instant(query.at), client);
            }
            keys(query, actor.owner ? ["designationId", "at"] : ["designationId"]);
            const designation = query.designationId === undefined ? null : id(query.designationId);
            if (designation) await this.designations.find(actor, designation, client);
            return this.service.effectiveSalary(actor.tenantId, designation, instant(query.at), client);
        });
    }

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
