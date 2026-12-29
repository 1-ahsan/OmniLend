import { allocate, restoredSettlement, identifier, receiptAmount, requirePayment } from "../domain/payment.js";

function receipt(row) {
    requirePayment(row);
    return { id:row.id, saleId:row.sale_id, receivedBy:row.received_by, amount:row.amount,
        status:row.status, confirmedAt:row.confirmed_at, closedAt:row.closed_at,
        ...(row.status==="reversed" && {closedBy:row.closed_by, closeReason:row.close_reason}) };
}

export class PaymentService {
    constructor(dependencies) {
        Object.assign(this, dependencies);
    }

    async write(actor, operation, execute) {
        const reversal = operation === "reverse";
        requirePayment(actor?.role === (reversal ? "MANAGER" : "DATA_OPERATOR") &&
            actor.employeeId && actor.branchId && actor.tenantId, 403, "Payment access denied");
        return this.unitOfWork.execute(async client => {
            const repo = this.repository(actor, client);
            const sales=this.sales?.beginPayment
                ? await this.sales.beginPayment(actor,operation,client) : this.sales;
            await this.authorization.authorizeWrite(actor, "payment:" + operation, client);
            const branch = await repo.branch();
            requirePayment(branch && !branch.deleted_at && ["active","inactive"].includes(branch.status),
                403, "Branch unavailable");
            if (!reversal) await repo.lockCash(actor.employeeId);
            const result = await execute({ actor, client, repo, sales });
            if (result.replay) return receipt(result.replay);
            const data = receipt(result.row);
            const event = { tenantId:actor.tenantId, entityType:"payment", entityId:data.id };
            const metadata = { important:true };
            const action = "payment." + data.status;
            await this.audit.log({ ...event, branchId:actor.branchId, userId:actor.id, action, metadata,
                oldValues:result.before ? receipt(result.before) : null,
                newValues:{ ...data, ...result.details } }, client);
            const recipientUserIds = await this.ownerRecipientIds(actor.tenantId, client);
            if (recipientUserIds.length) await this.notifications.notifyMany({ ...event, recipientUserIds,
                actorUserId:actor.id, type:action, title:"Cash receipt", message:"Receipt " + data.status + ".",
                metadata }, client);
            return data;
        });
    }

    async plan({ actor, repo, client, sales }, saleId, amount, isConfirmation=false) {
        const scope = { tenantId:actor.tenantId, branchId:actor.branchId, saleId };
        requirePayment(typeof sales?.lockReceivable === "function", 503, "Sales receivable unavailable");
        const sale = await sales.lockReceivable({ ...scope, amount }, client);
        requirePayment(sale?.saleId === saleId && sale.branchId === scope.branchId, 404, "Sale unavailable");
        requirePayment(sale.status === "approved", 409, "Approved sale required");
        if (sale.awaitingIssue) {
            requirePayment(!isConfirmation,409,"Delivery required before posting");
            return {scope};
        }
        const balances = await repo.balances(sale);
        requirePayment(balances, 409, "Sale requires reconciliation");
        return { scope, ...allocate(sale, balances, amount) };
    }

    record(actor, input) {
        return this.write(actor, "record", async context => {
            const saleId = identifier(input?.saleId);
            const key = identifier(input?.requestKey);
            const amount = receiptAmount(input?.amount);
            const replay = await context.repo.own({ key });
            if (replay) {
                requirePayment(replay.sale_id === saleId && replay.amount === amount, 409, "Request key conflict");
                return { replay };
            }
            await this.plan(context, saleId, amount);
            const row = await context.repo.record(saleId, amount, key);
            requirePayment(row, 409, "Request key conflict");
            return { row };
        });
    }

    async recoveryBonus(operation,actor,client,row,assignment) {
        requirePayment(this.compensation,503,"Compensation unavailable");
        const ctx={actor,client};
        if (operation==="reverseRecoveryBonus") return this.compensation.reverseRecoveryBonus(ctx,{paymentId:row.id});
        return this.compensation.recordRecoveryBonus(ctx,{
            paymentId:row.id,employeeId:assignment.employeeId,
            assignmentRevision:assignment.assignmentRevision,amount:row.amount
        });
    }

    confirm(actor, paymentId) {
        return this.write(actor, "confirm", async context => {
            const { repo, client, sales } = context;
            const current = await repo.own({ id:identifier(paymentId) }, false);
            requirePayment(current, 404, "Receipt unavailable");
            if (current.status === "confirmed") return { replay:current };
            requirePayment(current.status === "recorded");
            requirePayment(typeof sales?.syncCollectionState === "function", 503, "Sales settlement unavailable");
            const { scope, splits, settlement } = await this.plan(context, current.sale_id, current.amount, true);
            const before = await repo.own({ id:current.id });
            requirePayment(before?.status === "recorded");
            const row = await repo.confirm(before, splits);
            requirePayment(row);
            const changes = await sales.syncCollectionState({ ...scope, ...settlement,
                cause:"payment.confirmed", paymentId:row.id }, client);
            if (changes?.assignment?.employeeId)
                await this.recoveryBonus("recordRecoveryBonus",actor,client,row,changes.assignment);
            return { row, before, details:{ splits, settlement, changes, custody:await repo.custody() } };
        });
    }

    reverse(actor, paymentId, reason) {
        return this.write(actor, "reverse", async ({ repo, client, sales }) => {
            const id = identifier(paymentId);
            const text = typeof reason === "string" ? reason.trim() : "";
            requirePayment(text && [...text].length <= 500 && !text.includes("\0"),
                400, "Reversal reason must contain 1 to 500 characters");
            // The immutable receiver determines the cash lock. No financial row locks before it.
            const target = await repo.reversalTarget(id);
            requirePayment(target, 404, "Receipt unavailable");
            await repo.lockCash(target.received_by);
            const current = await repo.reversalTarget(id);
            if (current.status === "reversed") {
                requirePayment(current.closed_by === actor.employeeId && current.close_reason === text,
                    409, "Payment already reversed");
                return { replay:current };
            }
            requirePayment(current.status === "confirmed", 409, "Confirmed payment required");
            requirePayment(typeof sales?.lockReceivable === "function" &&
                typeof sales.syncCollectionState === "function", 503, "Sales settlement unavailable");
            const scope = { tenantId:actor.tenantId, branchId:actor.branchId, saleId:current.sale_id };
            const sale = await sales.lockReceivable(scope, client);
            requirePayment(sale?.saleId === scope.saleId && sale.branchId === scope.branchId,
                404, "Sale unavailable");
            requirePayment(["approved","completed"].includes(sale.status), 409, "Sale cannot be reopened");
            const before = await repo.reversalTarget(id,true);
            requirePayment(before.status === "confirmed");
            if (before.funds_down) requirePayment(sale.delivered === false, 409,
                "Down payment requires verified undelivered sale");
            const row = await repo.reverse(id,text);
            requirePayment(row, 409, "Insufficient unreserved Operator cash");
            const remaining = await repo.balances(sale);
            requirePayment(remaining, 409, "Sale requires reconciliation");
            const settlement = restoredSettlement(sale, remaining);
            const changes = await sales.syncCollectionState({ ...scope, ...settlement,
                cause:"payment.reversed", paymentId:id }, client);
            // Only the original payment ledger entry determines reversal attribution.
            await this.recoveryBonus("reverseRecoveryBonus",actor,client,row);
            return { row, before, details:{ settlement, changes,
                custody:await repo.custody(actor.branchId,before.received_by) } };
        });
    }

    void(actor, paymentId, reason) {
        return this.write(actor, "void", async ({ repo }) => {
            requirePayment(typeof reason === "string" && reason.trim() && reason.length <= 500
                && !reason.includes("\0"), 400, "Void reason required");
            const before = await repo.own({ id:identifier(paymentId) });
            requirePayment(before, 404, "Receipt unavailable");
            if (before.status === "voided" && before.close_reason === reason.trim()) return { replay:before };
            requirePayment(before.status === "recorded");
            return { before, row:await repo.void(before.id, reason.trim()), details:{ reason:reason.trim() } };
        });
    }
}
