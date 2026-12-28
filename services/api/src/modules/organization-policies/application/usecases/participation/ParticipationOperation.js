import { check } from "../../../domain/entities/Designation.js";

export default class ParticipationOperation {
    constructor(dependencies) {
        Object.assign(this, dependencies);
    }

    async run(user, write, operation) {
        return this.unitOfWork.execute(async client => {
            const actor = write
                ? await this.service.writeActor(user, "participation-limit", "manage", client)
                : await this.designations.actor(user, "view", client, "participation-limit");
            check(actor.owner, 403, "Owner access required");
            return operation(actor, client);
        });
    }
}
