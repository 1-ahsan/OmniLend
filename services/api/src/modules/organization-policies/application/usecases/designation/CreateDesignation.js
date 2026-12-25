import DesignationOperation from "./DesignationOperation.js";
import Designation from "../../../domain/entities/Designation.js";
import { keys, id } from "../../validators/DesignationValidator.js";

export default class CreateDesignation extends DesignationOperation {
    async execute(user, body) {
        return this.run(user, "create", async (actor, client) => {
            keys(body, actor.owner ? ["name", "branchId"] : ["name"]);
            const branch = actor.owner ? (body.branchId == null ? null : id(body.branchId)) : actor.branchId;
            if (actor.owner && branch) await this.repository.requireBranch(actor.tenantId, branch, client);
            const row = await this.repository.create(actor, branch, Designation.nameOf(body.name), client);
            return this.record(actor, "create", null, row, client);
        });
    }
}
