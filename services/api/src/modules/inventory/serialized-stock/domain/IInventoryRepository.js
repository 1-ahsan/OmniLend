export class IInventoryRepository {
    async lockCostScope(actor, client, purpose) { throw new Error("Not implemented"); }
    async unitCosts(actor, ids, client, draftId = null) { throw new Error("Not implemented"); }
    async applyTransfer(actor,doc,units,status,client) { throw new Error("Not implemented"); }
    async returnUnits(actor, doc, client) { throw new Error("Not implemented"); }
    async allowed(actor, client) { throw new Error("Not implemented"); }
    async read(tenant, kind, filters) { throw new Error("Not implemented"); }
    async canReceive(actor, batch, client) { throw new Error("Not implemented"); }
    async lockReceipt(tenant, batch, client) { throw new Error("Not implemented"); }
    async insert(actor, batch, unit, client) { throw new Error("Not implemented"); }
}
