export class IInventoryRepository {
    async allowed(actor, client) { throw new Error("Not implemented"); }
    async read(tenant, kind, filters) { throw new Error("Not implemented"); }
    async canReceive(actor, batch, client) { throw new Error("Not implemented"); }
    async lockReceipt(tenant, batch, client) { throw new Error("Not implemented"); }
    async insert(actor, batch, unit, client) { throw new Error("Not implemented"); }
}
