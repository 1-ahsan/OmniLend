export default class IBonusPolicyRepository {
    async read(actor, filters, client) { throw new Error("Implement read"); }
    async insert(actor, data, policyKey, client) { throw new Error("Implement insert"); }
    async close(actor, prior, end, discontinue, client) { throw new Error("Implement close"); }
    async resetVersion(actor, prior, end, client) { throw new Error("Implement resetVersion"); }
    async recipients(tenant, ids, client) { throw new Error("Implement recipients"); }
}
