export class IVendorLedgerRepository {
    async postReturn(doc) { throw new Error("postReturn required"); }
    async post(source,event,amount) { throw new Error("post required"); }
    async reverse(payment) { throw new Error("reverse required"); }
    async balance(vendorId,branchId) { throw new Error("balance required"); }
    async list(operation,filters,pagination) { throw new Error("list required"); }
}
