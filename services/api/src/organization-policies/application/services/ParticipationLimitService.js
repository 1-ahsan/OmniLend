import { unlimited } from "../../domain/entities/ParticipationLimit.js";

export default class ParticipationLimitService {
    constructor(repository) {
        this.repository = repository;
    }

    async getEffectiveLimits(tenant, client) {
        return await this.repository.current(tenant, client) ?? { id: null, ...unlimited };
    }
}
