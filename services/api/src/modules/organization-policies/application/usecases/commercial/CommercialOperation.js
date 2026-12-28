import { check } from "../../../../../shared/validation/references.js";

export default class CommercialOperation {
    constructor(dependencies) { Object.assign(this, dependencies); }

    run(user, write, operation) {
        return this.unitOfWork.execute(async client => {
            const actor = write
                ? await this.service.writeActor(user, this.resource, "manage", client)
                : await this.designations.actor(user, "view", client, this.resource);
            check(actor.owner || (!write && actor.branchId), 403, "Policy access denied");
            return operation(actor, client);
        });
    }
}
