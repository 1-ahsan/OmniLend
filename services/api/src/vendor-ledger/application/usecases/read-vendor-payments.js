import { check,fields,uuid } from "../../domain/vendor-payment.js";
import { pagination,branchScope } from "./read-vendor-ledger.js";

export class ReadVendorPayments {
    async execute({repo,actor,id,history,filters}) {
        fields(filters,id?["page","limit"]:["page","limit","branchId","status","vendorId"]);
        if (id) {
            const current=await repo.find(id);
            if (!history) return current;
        }
        if (filters.vendorId!==undefined) uuid(filters.vendorId);
        if (filters.status!==undefined) check(["pending_approval","approved","rejected"].includes(filters.status),400,"Invalid status");
        const branchId=branchScope(actor,filters.branchId);
        return repo.list({...filters,branchId},id,history,pagination(filters));
    }
}
