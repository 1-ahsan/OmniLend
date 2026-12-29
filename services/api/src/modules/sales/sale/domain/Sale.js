import { check } from "../../../identity/person/domain/Person.js";
import { parseMoney,formatMoney,subtract } from "../../../../shared/money.js";

export function assertTerms(terms,quote) {
    check(quote && terms.items.every((item,index)=>item.sellingPrice===quote.items[index]?.sellingPrice)
        && terms.minimumDownPayment===(quote.minimumDownPayment ?? null),
        409,"Commercial terms changed. Review and save the draft again.");
}

export function reconcile(sale,state) {
    const due = parseMoney(sale.downPaymentDue,14);
    const total = parseMoney(sale.totalAmount,14);
    let upfront, paid;
    try {
        if (typeof state?.hasPendingReceipts!=="boolean" || typeof state.effectiveDownPayment!=="string"
            || typeof state.effectiveTotal!=="string") throw new Error();
        upfront = parseMoney(state.effectiveDownPayment,14);
        paid = parseMoney(state.effectiveTotal,14);
    } catch {
        check(false,503,"Collections reconciliation unavailable");
    }
    check((upfront===0n || upfront===due) && upfront<=paid && paid<=total
        && (paid===0n || upfront===due),409,"Inconsistent confirmed allocations");
    return {hasPendingReceipts:state.hasPendingReceipts, effectiveTotal:formatMoney(paid),
        effectiveDownPayment:formatMoney(upfront), outstanding:formatMoney(subtract(total,paid,14)),
        awaitingDownPayment:upfront<due, awaitingDelivery:!sale.deliveredAt && (sale.items?.every(i=>!i.released && i.status==="RESERVED") ?? true)};
}

export function display(sale,state) {
    if (sale.status==="cancelled") return {...sale,awaitingDownPayment:false,awaitingDelivery:false};
    return {...sale,...reconcile(sale,state)};
}
