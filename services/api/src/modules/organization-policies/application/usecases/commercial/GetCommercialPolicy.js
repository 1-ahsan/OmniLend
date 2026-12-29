import CommercialOperation from "./CommercialOperation.js";

export default class GetCommercialPolicy extends CommercialOperation {
    execute(user) {
        return this.run(user, false, async (actor, client) => {
            const policy = await this.repository.current(actor.tenantId, client);
            return { configured: !!policy, source: policy ? "tenant" : null, policy };
        });
    }
}
