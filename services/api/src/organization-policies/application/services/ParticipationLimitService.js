import { unlimited, assertCapacity } from "../../domain/entities/ParticipationLimit.js";

export default class ParticipationLimitService {
    constructor(repository) {
        this.repository = repository;
    }

    async getEffectiveLimits(tenant, client) {
        return await this.repository.current(tenant, client) ?? { id: null, ...unlimited };
    }

    async getParticipationCounts(tenant, lookups, sourceDraftId, client) {
        return this.repository.counts(tenant, lookups, sourceDraftId, client);
    }

    // The caller holds the tenant lock and supplies only resolved, unique participants
    // and the verified source draft from its own transaction.
    async assertDraftMutationAllowed(actor, previous, proposed, sourceDraftId, client) {
        return this.evaluate(actor, previous, proposed, sourceDraftId, client, false);
    }

    async assertApprovalAllowed(actor, participants, sourceDraftId, client) {
        return this.evaluate(actor, [], participants, sourceDraftId, client, true);
    }

    async evaluate(actor, previous, proposed, sourceDraftId, client, strict) {
        const policy = await this.getEffectiveLimits(actor.tenantId, client);
        if (Object.keys(unlimited).every(key => policy[key] === null)) return;
        const counts = await this.getParticipationCounts(actor.tenantId,
            proposed.map(row => row.lookup), sourceDraftId, client);
        assertCapacity(policy, counts, previous, proposed, strict);
    }
}
