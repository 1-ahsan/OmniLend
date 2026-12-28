import { check } from "../../../../../shared/validation/references.js";

export default class CommercialOperation {
    constructor(dependencies) { Object.assign(this, dependencies); }

    run(user, write, operation) {
        return this.unitOfWork.execute(async client => {
            if (write) await this.service.lockTenant(user.tenantId, client);
            const actor = await this.designations.actor(user, write ? "manage" : "view", client, this.resource);
            check(actor.owner || (!write && actor.branchId), 403, "Policy access denied");
            return operation(actor, client);
        });
    }
}
