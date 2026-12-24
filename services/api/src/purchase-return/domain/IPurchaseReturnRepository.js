export class IPurchaseReturnRepository {
    async lockPurchase(id) { throw new Error("lockPurchase required"); }
    async resolve(id,selectors,returnId) { throw new Error("resolve required"); }
    async replay(key,hash) { throw new Error("replay required"); }
    async create(p,why,values,key,hash) { throw new Error("create required"); }
    async edit(old,why,values) { throw new Error("edit required"); }
    async transition(old,status,why=null,automatic=false) { throw new Error("transition required"); }
    async claim(r) { throw new Error("claim required"); }
    async release(r) { throw new Error("release required"); }
    async find(id,lock=false) { throw new Error("find required"); }
    async event(event,old,next) { throw new Error("event required"); }
    async recipients(audience,r) { throw new Error("recipients required"); }
    async list(f,page) { throw new Error("list required"); }
    async eligible(f,page) { throw new Error("eligible required"); }
    async history(id,page) { throw new Error("history required"); }
    async reconciliation(id) { throw new Error("reconciliation required"); }
}
