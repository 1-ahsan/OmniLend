import { allocate, identifier, receiptAmount, requirePayment } from "../domain/payment.js";

function receipt(row) {
    requirePayment(row);
    return { id:row.id, saleId:row.sale_id, receivedBy:row.received_by, amount:row.amount,
        status:row.status, confirmedAt:row.confirmed_at, closedAt:row.closed_at };
}

export class PaymentService {
    constructor(dependencies) {
        Object.assign(this, dependencies);
    }

    async write(actor, operation, execute) {
        requirePayment(actor?.role === "DATA_OPERATOR" &&
            actor.employeeId && actor.branchId && actor.tenantId, 403, "Payment access denied");
        return this.unitOfWork.execute(async client => {
            const repo = this.repository(actor, client);
            // Authorization holds shared tenant and branch locks. Serialize only this cash custodian.
            await this.authorization.authorizeWrite(actor, "payment:" + operation, client);
            const branch = await repo.branch();
            requirePayment(branch && !branch.deleted_at && ["active","inactive"].includes(branch.status),
                403, "Branch unavailable");
            await repo.lockCash(actor.employeeId);
            const result = await execute({ actor, client, repo });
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

    async plan({ actor, repo, client }, saleId, amount) {
        const scope = { tenantId:actor.tenantId, branchId:actor.branchId, saleId };
        requirePayment(typeof this.sales?.lockReceivable === "function", 503, "Sales receivable unavailable");
        const sale = await this.sales.lockReceivable(scope, client);
        requirePayment(sale?.saleId === saleId && sale.branchId === scope.branchId, 404, "Sale unavailable");
        requirePayment(sale.status === "approved", 409, "Approved sale required");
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

    confirm(actor, paymentId) {
        return this.write(actor, "confirm", async context => {
            const { repo, client } = context;
            const current = await repo.own({ id:identifier(paymentId) }, false);
            requirePayment(current, 404, "Receipt unavailable");
            if (current.status === "confirmed") return { replay:current };
            requirePayment(current.status === "recorded");
            requirePayment(typeof this.sales?.syncCollectionState === "function", 503, "Sales settlement unavailable");
            const { scope, splits, settlement } = await this.plan(context, current.sale_id, current.amount);
            const before = await repo.own({ id:current.id });
            requirePayment(before?.status === "recorded");
            const row = await repo.confirm(before, splits);
            requirePayment(row);
            const changes = await this.sales.syncCollectionState({ ...scope, ...settlement,
                cause:"payment.confirmed", paymentId:row.id }, client);
            return { row, before, details:{ splits, settlement, changes, custody:await repo.custody() } };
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
