import { check,uuid } from "../../domain/vendor-payment.js";

export class VendorLedgerService {
    constructor(dependencies) { Object.assign(this,dependencies); }

    postReceipt(actor,purchase,client) {
        return this.receipt.execute(this.repository(client,actor),purchase);
    }

    postAdjustment(actor,old,next,client) {
        return this.adjustment.execute(this.repository(client,actor),old,next);
    }

    async execute(operation,actor,{id,filters}) {
        const outstanding=operation==="outstanding-purchases";
        check(actor?.tenantId && (actor.role==="OWNER" || (actor.branchId && actor.employeeId &&
            (actor.role==="MANAGER" || (outstanding && actor.role==="DATA_OPERATOR")))),403,"Ledger access denied");
        return this.work.execute(async client=>{
            await this.access(client,actor).authorize(outstanding?"vendor_ledger:outstanding":"vendor_ledger:view");
            await this.vendors.forSettlement(actor,uuid(id),client,false);
            return this.read.execute(this.repository(client,actor),actor,operation,id,filters);
        });
    }
}
