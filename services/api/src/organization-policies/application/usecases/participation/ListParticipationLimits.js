import ParticipationOperation from "./ParticipationOperation.js";
import { pagination } from "../../validators/ParticipationLimitValidator.js";

export default class ListParticipationLimits extends ParticipationOperation {
    execute(user, query) {
        return this.run(user, false, async (actor, client) => {
            const { page, limit } = pagination(query);
            return { items: await this.repository.history(actor.tenantId, page, limit, client), page, limit };
        });
    }
}
