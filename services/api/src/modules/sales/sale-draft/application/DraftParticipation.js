import { check } from "../../../identity/person/domain/Person.js";
import { assertCapacity } from "../domain/ParticipationCapacity.js";

export class DraftParticipation {
    constructor(getEffectiveLimits, repository) {
        this.getEffectiveLimits = getEffectiveLimits;
        this.repository = repository;
    }

    // The caller holds the tenant lock and supplies only resolved, unique participants
    // and the verified source draft from its own transaction.
    async assertDraftMutationAllowed(actor, previous, proposed, sourceDraftId, client) {
        return this.evaluate(actor, previous, proposed, sourceDraftId, client, false);
    }

    async assertApprovalAllowed(actor, participants, sourceDraftId, client) {
        check(participants.some(row => row.position===0),400,"Buyer required for approval");
        return this.evaluate(actor, [], participants, sourceDraftId, client, true);
    }

    async evaluate(actor, previous, proposed, sourceDraftId, client, strict) {
        const policy = await this.getEffectiveLimits(actor.tenantId, client);
        if (policy.maxCustomerParticipation === null && policy.maxGuarantorParticipation === null
            && policy.maxCombinedParticipation === null) return;
        const counts = await this.repository(actor, client).counts(
            proposed.map(row => row.lookup), sourceDraftId);
        assertCapacity(policy, counts, previous, proposed, strict);
    }
}
