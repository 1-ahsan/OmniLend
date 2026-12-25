export class IPurchaseRepository {
    async authorize(permission) { throw new Error("Not implemented"); }
    async lockBranch(id) { throw new Error("Not implemented"); }
    async find(id) { throw new Error("Not implemented"); }
    async lockPurchase(id) { throw new Error("Not implemented"); }
    async list(filters, id) { throw new Error("Not implemented"); }
    async create(body, vendorId, key, hash) { throw new Error("Not implemented"); }
    async replay(key, hash) { throw new Error("Not implemented"); }
    async replaceItems(id, items) { throw new Error("Not implemented"); }
    async decide(id, reason) { throw new Error("Not implemented"); }
    async save(id, status, body, increment) { throw new Error("Not implemented"); }
    async reserve(id, active) { throw new Error("Not implemented"); }
    async validateProducts(items) { throw new Error("Not implemented"); }
    async setCosts(id, items) { throw new Error("Not implemented"); }
    async hasReceipts(id) { throw new Error("Not implemented"); }
    async dependencies(id) { throw new Error("Not implemented"); }
    async correction(old, next, reason) { throw new Error("Not implemented"); }
    async recipients(branch, operator) { throw new Error("Not implemented"); }
}
