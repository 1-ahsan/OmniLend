import { check,fields,uuid } from "../../domain/vendor-payment.js";
import { pagination, branchScope } from "../../../../../shared/validation/procurementReads.js";

export class ReadVendorPayments {
    async execute({repo,actor,id,history,filters}) {
        fields(filters,id?["page","limit"]:["page","limit","branchId","actionable","status","vendorId"]);
        if (id) {
            const current=await repo.find(id);
            if (!history) return current;
        }
        if (filters.vendorId!==undefined) uuid(filters.vendorId);
        if (filters.status!==undefined) check(["pending_approval","approved","rejected"].includes(filters.status),400,"Invalid status");
        const branchId=branchScope(actor,filters.branchId);
        const page=pagination(filters);
        const {actionable="false"}=filters;
        check(["true","false"].includes(actionable),400,"Invalid actionable filter");
        if (actionable==="true") {
            if (filters.status && filters.status!=="pending_approval") {
                return {data:[],pagination:{page:page.page,limit:page.limit,total:0,totalPages:0}};
            }
            filters={...filters,status:"pending_approval"};
        }
        return repo.list({...filters,branchId},id,history,page);
    }
}
