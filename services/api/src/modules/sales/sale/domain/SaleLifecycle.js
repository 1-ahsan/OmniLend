import { check,fields,uuid } from "../../../identity/person/domain/Person.js";
import { add,formatMoney,parseMoney,subtract } from "../../../../shared/money.js";
import { reconcile } from "./Sale.js";

const calendar = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Karachi",year:"numeric",month:"2-digit",day:"2-digit"});
export const businessDate = instant => calendar.format(instant);
const lifecycles = ["awaiting_payment","awaiting_delivery","active_repayment","overdue","settled","cancelled"];

export function readFilters(actor,query,detail) {
    fields(query,detail ? [] : ["branchId","lifecycle","overdue","page","limit"]);
    const {branchId,lifecycle,overdue,page="1",limit="20"} = query;
    check(lifecycle===undefined || lifecycles.includes(lifecycle),400,"Invalid lifecycle");
    check(overdue===undefined || ["true","false"].includes(overdue),400,"Invalid overdue filter");
    check([page,limit].every(v=>typeof v==="string" && /^[1-9]\d{0,9}$/.test(v))
        && Number(page)<=2147483647 && Number(limit)<=100,400,"Invalid pagination");
    const branch = branchId===undefined ? actor.branchId : uuid(branchId);
    check(actor.role==="OWNER" || branch===actor.branchId,403,"Branch access denied");
    return {branch,lifecycle,overdue:overdue===undefined ? undefined : overdue==="true",
        page:Number(page),limit:Number(limit),offset:(Number(page)-1)*Number(limit)};
}

function evidence(valid) {
    check(valid,503,"Collections allocation evidence unavailable or inconsistent");
}

function confirmationDate(value) {
    evidence(typeof value==="string" && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2}))?$/.test(value));
    const day = value.slice(0,10);
    evidence(Number.isFinite(Date.parse(value)) && new Date(day).toISOString().startsWith(day));
    return day===value ? day : businessDate(new Date(value));
}

// Totals are supplied independently of the schedule. Never spread an aggregate over unpaid rows.
export function installmentProgress(sale,rows,state,today) {
    evidence(Array.isArray(state?.allocations));
    const financed = subtract(parseMoney(sale.totalAmount,14),parseMoney(sale.downPaymentDue,14),14);
    const expected = sale.deliveredAt && financed>0n ? sale.months : 0;
    evidence(rows.length===expected);
    const byId = new Map(rows.map(r=>[r.id,{paid:0n,early:0n,due:r.dueDate,allocations:[]}]));
    let credited = parseMoney(state.effectiveDownPayment,14);
    for (const a of state.allocations) {
        evidence(a && typeof a==="object");
        if (["pending","voided","reversed"].includes(a.status)) continue;
        evidence(a.status===undefined || a.status==="confirmed");
        const line = byId.get(a.installmentId);
        evidence(line && typeof a.amount==="string");
        const confirmedOn = confirmationDate(a.confirmedAt);
        evidence(confirmedOn<=today);
        let amount;
        try {
            amount = parseMoney(a.amount,12);
            evidence(amount>0n);
            line.paid = add(line.paid,amount,12);
            credited = add(credited,amount,14);
        } catch { evidence(false); }
        const advance = confirmedOn<line.due;
        if (advance) line.early = add(line.early,amount,12);
        line.allocations.push({amount:formatMoney(amount),confirmedOn,advance});
    }
    evidence(credited===parseMoney(state.effectiveTotal,14));
    let scheduled=0n, overdueAmount=0n, advancePaid=0n, partial=false;
    const installments = rows.map((row,index)=>{
        const {paid,early,allocations} = byId.get(row.id);
        const amount = parseMoney(row.amount,12);
        evidence(row.installmentNo===index+1 && paid<=amount);
        scheduled = add(scheduled,amount,14);
        const remaining = subtract(amount,paid,12);
        const overdue = remaining>0n && row.dueDate<today;
        const isPartial = paid>0n && remaining>0n;
        partial ||= isPartial;
        if (overdue) overdueAmount = add(overdueAmount,remaining,14);
        advancePaid = add(advancePaid,early,14);
        return {...row,paid:formatMoney(paid),outstanding:formatMoney(remaining),overdue,isPartial,
            advancePaid:formatMoney(early),allocations,
            status:!remaining ? "paid" : overdue ? "overdue" : isPartial ? "partial" : "pending"};
    });
    evidence(scheduled===(sale.deliveredAt ? financed : 0n));
    return {installments,hasPartialInstallment:partial,advancePaid:formatMoney(advancePaid),
        overdue:overdueAmount>0n,overdueAmount:formatMoney(overdueAmount)};
}

export function lifecycle(sale,rows,state,today) {
    if (sale.status==="cancelled") return {lifecycle:"cancelled",financialStatus:"cancelled",
        awaitingDownPayment:false,awaitingDelivery:false,settled:false,overdue:false,overdueAmount:"0.00",
        outstanding:"0.00",installments:[],advancePaid:"0.00",hasPartialInstallment:false};
    const financial = reconcile(sale,state);
    const progress = installmentProgress(sale,rows,state,today);
    const settled = financial.outstanding==="0.00";
    const awaitingDelivery = !sale.deliveredAt;
    evidence(sale.status!=="completed" || settled);
    const stage = settled ? "settled" : financial.awaitingDownPayment ? "awaiting_payment"
        : awaitingDelivery ? "awaiting_delivery" : progress.overdue ? "overdue" : "active_repayment";
    return {...financial,...progress,settled,awaitingDelivery,lifecycle:stage,
        financialStatus:settled ? "settled" : financial.effectiveTotal==="0.00" ? "unpaid" : "partial"};
}

export function matches(progress,filters) {
    if (filters.overdue!==undefined && filters.overdue!==progress.overdue) return false;
    switch (filters.lifecycle) {
        case undefined: return true;
        case "awaiting_payment": return progress.awaitingDownPayment;
        case "awaiting_delivery": return progress.awaitingDelivery;
        case "overdue": return progress.overdue;
        default: return progress.lifecycle===filters.lifecycle;
    }
}
