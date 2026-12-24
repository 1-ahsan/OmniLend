import {check,fields,uuid} from "../../domain/purchase-return.js";
import {date} from "../../../purchase/domain/purchase.js";
import {branchScope,pagination} from "../../../vendor-ledger/application/usecases/read-vendor-ledger.js";

export class ReadPurchaseReturns {
    async execute({actor,repo,id,filters:f,operation}) {
        const page=pagination(f);
        if (id) {
            fields(f,operation==="history"?["page","limit"]:[]);
            const result=await repo.find(id);
            if (operation==="history") return repo.history(id,page);
            if (operation==="reconciliation") {
                check(result.status==="approved",409,"Approved return required");
                return repo.reconciliation(id);
            }
            return result;
        }
        fields(f,["page","limit","branchId","vendorId","purchaseId","status","from","to"]);
        for (const k of ["vendorId","purchaseId"]) if (k in f) uuid(f[k]);
        for (const k of ["from","to"]) if (k in f) date(f[k]);
        check(!f.from || !f.to || f.from<=f.to,400,"Invalid date range");
        check(f.status===undefined || ["pending_approval","approved","rejected"].includes(f.status),400,"Invalid status");
        return repo.list({...f,branchId:branchScope(actor,f.branchId)},page);
    }
}
