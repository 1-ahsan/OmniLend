export class IVendorPaymentRepository {
    async returnBalance(doc) { throw new Error("returnBalance required"); }
    async returnAllocations(doc) { throw new Error("returnAllocations required"); }
    async advanceVersion(doc,id) { throw new Error("advanceVersion required"); }
    async releaseAllocation(doc,row,version,replacement) { throw new Error("releaseAllocation required"); }
    async lockBranch(id) { throw new Error("lockBranch required"); }
    async authorize(permission) { throw new Error("authorize required"); }
    async recipients(audience,payment) { throw new Error("recipients required"); }
    async create(payment,key,hash) { throw new Error("create required"); }
    async replay(key,hash) { throw new Error("replay required"); }
    async correction(old,next,reason) { throw new Error("correction required"); }
    async list(filters,id,history,pagination) { throw new Error("list required"); }
    async find(id,lock) { throw new Error("find required"); }
    async lockPurchases(payment,previous) { throw new Error("lockPurchases required"); }
    async save(payment,status,automatic) { throw new Error("save required"); }
    async allocate(payment,items,requested) { throw new Error("allocate required"); }
    async reverseAllocations(payment) { throw new Error("reverseAllocations required"); }
}
