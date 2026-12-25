import ParticipationOperation from "./ParticipationOperation.js";

export default class GetParticipationLimits extends ParticipationOperation {
    execute(user) {
        return this.run(user, false, async (actor, client) => {
            const policy = await this.participation.getEffectiveLimits(actor.tenantId, client);
            return { source: policy.id ? "tenant" : "system", configured: !!policy.id, policy };
        });
    }
}
