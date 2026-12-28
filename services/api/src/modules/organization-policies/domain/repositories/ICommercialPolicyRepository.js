export default class ICommercialPolicyRepository {
    async current(tenant, client) { throw new Error("Implement current"); }
    async history(tenant, page, limit, client) { throw new Error("Implement history"); }
    async publish(actor, previous, data, client) { throw new Error("Implement publish"); }
}
