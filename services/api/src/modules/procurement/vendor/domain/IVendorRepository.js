export class IVendorRepository {
    async allowed(actor, permission, client) { throw new Error("Not implemented"); }
    async create(actor, data, client) { throw new Error("Not implemented"); }
    async search(tenantId, filters) { throw new Error("Not implemented"); }
    async find(tenantId, id, client, lock) { throw new Error("Not implemented"); }
    async update(tenantId, id, changes, client) { throw new Error("Not implemented"); }
}
