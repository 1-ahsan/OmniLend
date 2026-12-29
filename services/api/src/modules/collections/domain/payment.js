import { add, formatMoney, parseMoney, subtract } from "../../../shared/money.js";

export function requirePayment(ok, statusCode = 409, message = "Invalid payment state") {
    if (!ok) throw Object.assign(new Error(message), { statusCode });
}

export function identifier(value) {
    requirePayment(typeof value === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value),
        400, "Invalid identifier");
    return value.toLowerCase();
}

export function receiptAmount(value) {
    try {
        if (typeof value === "string") {
            const amount = parseMoney(value, 14);
            if (amount > 0n) return formatMoney(amount);
        }
    } catch (error) {
        if (!(error instanceof RangeError || error instanceof TypeError)) throw error;
    }
    requirePayment(false, 400, "Expected a positive decimal amount");
}

// Only Sales supplies the approved terms. Never redistribute or rewrite the schedule.
export function allocate(sale, applied, amount) {
    return project(sale, applied, parseMoney(amount, 14));
}

export function restoredSettlement(sale, applied) {
    return project(sale, applied, null).settlement;
}

function project(sale, applied, incoming) {
    const total = parseMoney(sale.totalAmount, 14);
    const required = parseMoney(sale.requiredDownPayment, 14);
    const amounts = new Map(applied.map(row => [row.installment_id, parseMoney(row.amount, 14)]));
    const priorDown = amounts.get(null) ?? 0n;
    requirePayment(priorDown === 0n || priorDown === required);
    amounts.delete(null);
    const down = subtract(required, priorDown, 14);
    const posting = incoming !== null;
    let rest = incoming ?? 0n;
    if (posting) requirePayment(rest >= down, 409, "Full down payment required");
    else requirePayment(!down || !amounts.size, 409, "Reverse dependent receipts first");
    const splits = [];
    function apply(kind, installmentId, value) {
        if (value === 0n) return;
        splits.push({ kind, installmentId, amount:formatMoney(value) });
        rest = subtract(rest, value, 14);
    }
    if (posting) apply("down_payment", null, down);
    let scheduled = required, outstanding = posting ? 0n : down;
    const ids = new Set();
    const lines = [...sale.installments].sort((a,b) => a.dueDate.localeCompare(b.dueDate)
        || a.installmentNo - b.installmentNo || a.id.localeCompare(b.id));
    const installments = lines.map(line => {
        requirePayment(line.status !== "cancelled" && !ids.has(line.id));
        ids.add(line.id);
        const due = parseMoney(line.amount, 12);
        scheduled = add(scheduled, due, 14);
        const paid = amounts.get(line.id) ?? 0n;
        amounts.delete(line.id);
        requirePayment(due > 0n && paid <= due);
        const part = rest < due - paid ? rest : due - paid;
        apply("installment", line.id, part);
        const next = add(paid, part, 12);
        outstanding = add(outstanding, due - next, 14);
        const status = next === due ? "paid" : line.dueDate < sale.businessDate ? "overdue"
            : next > 0n ? "partial" : "pending";
        return { id:line.id, paid:formatMoney(next), status };
    });
    requirePayment(scheduled === total && amounts.size === 0, 409, "Inconsistent approved terms");
    requirePayment(rest === 0n, 409, "Receipt exceeds outstanding sale balance");
    return { splits, settlement:{ installments, downPaid:formatMoney(posting ? required : priorDown),
        applied:formatMoney(total - outstanding), outstanding:formatMoney(outstanding) } };
}
