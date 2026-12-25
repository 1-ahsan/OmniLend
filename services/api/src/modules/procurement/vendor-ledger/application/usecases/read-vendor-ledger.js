import { check,fields } from "../../domain/vendor-payment.js";
import { date, pagination, branchScope } from "../../../../../shared/validation/procurementReads.js";
export { pagination, branchScope };

export class ReadVendorLedger {
    async execute(repo,actor,operation,vendorId,filters) {
        const allowed=["branchId"];
        if (operation!=="balance") allowed.push("page","limit");
        if (operation==="ledger") allowed.push("from","to","entryType");
        fields(filters,allowed);
        const branchId=branchScope(actor,filters.branchId);
        if (operation==="balance") return repo.balance(vendorId,branchId);
        if (filters.from!==undefined) date(filters.from);
        if (filters.to!==undefined) date(filters.to);
        check(!filters.from || !filters.to || filters.from<=filters.to,400,"Invalid range");
        if (filters.entryType!==undefined) check(["purchase_return","purchase_received","purchase_adjustment","payment_approved",
            "payment_reversal","payment_replacement"].includes(filters.entryType),400,"Invalid entry type");
        return repo.list(operation,{...filters,vendorId,branchId},pagination(filters));
    }
}
