import {check,fields,uuid} from "../../domain/purchase-return.js";
import {pagination} from "../../../vendor-ledger/application/usecases/read-vendor-ledger.js";

export class ReadReturnableUnits {
    async execute({repo,filters:f}) {
        fields(f,["page","limit","purchaseId","productId","q"]);
        for (const k of ["purchaseId","productId"]) if (k in f) uuid(f[k]);
        const q=f.q??"";
        check(typeof q==="string" && q.length<=150 && !q.includes("\0"),400,"Invalid search");
        return repo.eligible({...f,q:q.trim()},pagination(f));
    }
}
