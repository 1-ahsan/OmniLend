import {check,requireState} from "../../domain/stock-transfer.js";

export class ReadStockTransfers {
    async execute({actor,old,repo,operation,filters}) {
        if (operation==="read" && old) return old;
        const {page="1",limit="20",q="",status}=filters;
        check(/^[1-9]\d{0,8}$/.test(page) && /^[1-9]\d{0,2}$/.test(limit) && Number(limit)<=100 &&
            typeof q==="string" && q.length<=150 && !q.includes("\0") &&
            (status===undefined || typeof status==="string"),400,"Invalid transfer filters");
        if (operation==="read") {
            const {direction="all",actionable="false"}=filters;
            check(["all","incoming","outgoing"].includes(direction) && ["true","false"].includes(actionable),
                400,"Invalid transfer filters");
            if (direction!=="all" || actionable==="true")
                check(actor.role==="MANAGER" && actor.branchId,403,"Manager branch required");
            if (actionable==="true") await repo.authorize("approve");
            return repo.page(operation,old,{page:Number(page),limit:Number(limit),q,status,direction,actionable:actionable==="true"});
        }
        if (operation==="eligible") requireState(old,"pending_approval");
        return repo.page(operation,old,{page:Number(page),limit:Number(limit),q,status});
    }
}
