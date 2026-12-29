// Every operation uses the authenticated branch and the caller's transaction.
export class ISaleRepository {
    async readHeaders(filters,id,after) { throw new Error("Not implemented"); }
    async schedules(ids) { throw new Error("Not implemented"); }
    async readItems(sale) { throw new Error("Not implemented"); }
    async lockScope(active,branch) { throw new Error("Not implemented"); }
    async lockUnits(draftId,count) { throw new Error("Not implemented"); }
    async agents(limit,offset) { throw new Error("Not implemented"); }
    async validateAgent(id) { throw new Error("Not implemented"); }
    async validateReferrer(id) { throw new Error("Not implemented"); }
    async assign(saleId,agentId,revision,reason) { throw new Error("Not implemented"); }
    async insert(id,draft,customerId,quote,snapshot,referrer) { throw new Error("Not implemented"); }
    async lock(id) { throw new Error("Not implemented"); }
    async deliveryForKey(hash) { throw new Error("Not implemented"); }
    async issue(id,hash,ranges) { throw new Error("Not implemented"); }
    async cancel(id,reason) { throw new Error("Not implemented"); }
    async applyProgress(id,lines) { throw new Error("Not implemented"); }
    async settle(id,status) { throw new Error("Not implemented"); }
    async owners() { throw new Error("Not implemented"); }
}
