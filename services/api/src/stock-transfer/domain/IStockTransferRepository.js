export class IStockTransferRepository {
    async lockBranches(source,destination) { throw new Error("Not implemented"); }
    async authorize(permission) { throw new Error("Not implemented"); }
    async find(id,lock) { throw new Error("Not implemented"); }
    async create(source,reason,items) { throw new Error("Not implemented"); }
    async transition(doc,status,reason) { throw new Error("Not implemented"); }
    async attempt(doc,receipt) { throw new Error("Not implemented"); }
    async event(old,next,metadata) { throw new Error("Not implemented"); }
    async page(operation,doc,filters) { throw new Error("Not implemented"); }
}
