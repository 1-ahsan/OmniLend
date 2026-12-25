import { check } from "../../../domain/entities/Designation.js";

export default class ParticipationOperation {
    constructor(dependencies) {
        Object.assign(this, dependencies);
    }

    async run(user, write, operation) {
        return this.unitOfWork.execute(async client => {
            if (write) await this.service.lockTenant(user.tenantId, client);
            const actor = await this.designations.actor(user, write ? "manage" : "view", client, "participation-limit");
            check(actor.owner, 403, "Owner access required");
            return operation(actor, client);
        });
    }
}
