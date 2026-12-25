import { check, fields, uuid, date } from "../../domain/purchase.js";

function positive(value,max) {
    check(typeof value==="string" && /^[1-9]\d*$/.test(value) && Number(value)<=max,400,"Invalid pagination");
    return Number(value);
}

export class ReadPurchases {
    async execute(repo,actor,id,filters={},history=false) {
        if (id) {
            const purchase=await repo.find(id);
            if (!history) return purchase;
        }
        fields(filters,history ? ["page","limit"] :
            ["page","limit","q","actionable","status","productId","vendorId","branchId","fromDate","toDate"]);
        const {q="",status,fromDate,toDate}=filters;
        for (const key of ["productId","vendorId","branchId"]) if (key in filters) uuid(filters[key]);
        if (filters.branchId && actor.role!=="OWNER") check(uuid(filters.branchId)===actor.branchId,403,"Branch denied");
        check(typeof q==="string" && q.length<=100 && !q.includes("\0")
            && (status===undefined || ["draft","pending_approval","approved","received","rejected","cancelled"].includes(status)),
            400,"Invalid purchase filter");
        if (fromDate!==undefined) date(fromDate);
        if (toDate!==undefined) date(toDate);
        check(!fromDate || !toDate || fromDate<=toDate,400,"Invalid date range");
        const page=positive(filters.page ?? "1",2147483647);
        const limit=positive(filters.limit ?? "20",100);
        const {actionable="false"}=filters;
        check(["true","false"].includes(actionable),400,"Invalid actionable filter");
        if (actionable==="true") {
            if (filters.status && filters.status!=="pending_approval") {
                return {data:[],pagination:{page,limit,total:0,totalPages:0}};
            }
            filters={...filters,status:"pending_approval"};
        }
        const {data,total}=await repo.list({...filters,q:q.trim(),limit,offset:(page-1)*limit},id);
        return {data,pagination:{page,limit,total,totalPages:Math.ceil(total/limit)}};
    }
}
