export class ISaleDraftRepository {
    async lockBranch() { throw new Error("Not implemented"); }
    async list() { throw new Error("Not implemented"); }
    async find() { throw new Error("Not implemented"); }
    async counts(lookups, sourceDraftId) { throw new Error("Not implemented"); }
    async consumed(id) { throw new Error("Not implemented"); }
    async participants() { throw new Error("Not implemented"); }
    async replay() { throw new Error("Not implemented"); }
    async commercial(id) { throw new Error("Not implemented"); }
    async activeProducts(items) { throw new Error("Not implemented"); }
    async saveCommercial(id,input,quote,profiles,key,fingerprint) { throw new Error("Not implemented"); }
    async save() { throw new Error("Not implemented"); }
    async discardBranchDrafts(branchId) { throw new Error("Not implemented"); }
    async discard() { throw new Error("Not implemented"); }
}
