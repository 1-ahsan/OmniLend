import { check } from "../../../identity/person/domain/Person.js";
import { parseMoney } from "../../../../shared/money.js";
import { businessDate } from "../domain/SaleLifecycle.js";

// One instance per payment transaction. Never upgrade authorization's shared tenant lock.
export class SaleReceivables {
    constructor(service) { this.service=service; }

    async beginPayment(actor,operation,client) {
        check(client?.getTransactionStatus?.()==="T",400,"Active transaction required");
        const service=this.service;
        const repo=service.repository(actor,client);
        await repo.lockScope(false);
        const context={actor,client,repo};
        let previous,lockedId,assignment;
        return {
            async lockReceivable({saleId,amount},connection) {
                check(connection===client,400,"Transaction mismatch");
                lockedId=saleId;
                let sale=await service.describe(context,await repo.lock(saleId));
                assignment={employeeId:sale.recoveryAgentId,assignmentRevision:sale.recoveryAssignmentRevision};
                check(sale.status!=="cancelled",409,"Sale cancelled");
                check(sale.status!=="completed" || sale.outstanding==="0.00",503,"Missing settlement evidence");
                if (!sale.deliveredAt && operation!=="reverse") {
                    check(sale.status==="approved" && sale.awaitingDelivery && sale.effectiveTotal==="0.00",
                        409,"Sale cannot be delivered");
                    const due=parseMoney(sale.downPaymentDue,14);
                    check(due>0n,409,"Operator delivery required before collection");
                    const incoming=parseMoney(amount,14);
                    check(incoming>=due,409,"Full down payment required");
                    check(incoming<=parseMoney(sale.totalAmount,14),409,"Receipt exceeds outstanding sale balance");
                    if (operation==="record") return {saleId,branchId:sale.branchId,status:sale.status,awaitingIssue:true};
                    check(operation==="confirm",409,"Confirmation required");
                    // 067 reconciles immediately at confirmation. Stage 065 delivery in this
                    // transaction so splits reference actual installment IDs. Audit after posting.
                    previous=sale;
                    sale=await service.deliver.issue(repo,sale,null);
                }
                return {saleId,branchId:sale.branchId,customerId:sale.customerId,status:sale.status,
                    delivered:Boolean(sale.deliveredAt),totalAmount:sale.totalAmount,requiredDownPayment:sale.downPaymentDue,
                    businessDate:businessDate(service.clock()),installments:(await repo.schedules([saleId])).get(saleId)};
            },
            async syncCollectionState(state,connection) {
                check(connection===client,400,"Transaction mismatch");
                check(lockedId===state.saleId && ["confirm","reverse"].includes(operation),409,"Unlocked settlement");
                const sale=await repo.lock(state.saleId);
                const current=await service.describe(context,sale);
                check(current.effectiveTotal===state.applied && current.outstanding===state.outstanding
                    && current.effectiveDownPayment===state.downPaid,409,"Settlement mismatch");
                await repo.applyProgress(sale.id,state.installments);
                if (previous) await service.record(context,"sale.delivered",previous,current);
                const result=await service.settle(context,sale,current);
                return {assignment,saleId:sale.id,status:result.status,deliveredAt:result.deliveredAt,outstanding:result.outstanding};
            }
        };
    }
}
