export default class IParticipationLimitRepository {
    async current(tenant, client) { throw new Error("Implement current"); }
    async history(tenant, page, limit, client) { throw new Error("Implement history"); }
    async publish(actor, previous, limits, client) { throw new Error("Implement publish"); }
    async recipients(tenant, client) { throw new Error("Implement recipients"); }
    async counts(tenant, lookups, draftId, client) { throw new Error("Implement counts"); }
}
