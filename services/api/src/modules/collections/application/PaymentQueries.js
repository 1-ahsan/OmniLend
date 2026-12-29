import { identifier, requirePayment } from "../domain/payment.js";

function pageNumber(value, fallback, max) {
    if (value === undefined) return fallback;
    requirePayment(typeof value === "string" && /^[1-9]\d*$/.test(value) && Number(value) <= max,
        400, "Invalid pagination");
    return Number(value);
}

function filters(query, allowed) {
    requirePayment(Object.keys(query).every(key => allowed.includes(key)), 400, "Unsupported payment filter");
}

export class PaymentQueries {
    constructor({unitOfWork, authorization, repository}) {
        Object.assign(this, {unitOfWork, authorization, repository});
    }

    async #read(actor, execute) {
        const owner = actor?.role === "OWNER";
        const operator = actor?.role === "DATA_OPERATOR";
        requirePayment(actor?.tenantId && (owner || ((operator || actor.role === "MANAGER")
            && actor.branchId && actor.employeeId)), 403, "Payment access denied");
        return this.unitOfWork.execute(async client => {
            // Recheck the live session, branch assignment and permission on the same client as the query.
            await this.authorization.authorizeWrite(actor, "payment:view", client);
            const scope = { tenantId:actor.tenantId, branchId:owner ? null : actor.branchId,
                employeeId:operator ? actor.employeeId : null };
            return execute(this.repository(scope, client), scope);
        });
    }

    history(actor, query = {}) {
        return this.#read(actor, repo => {
            filters(query, ["page","limit","saleId","status"]);
            const page = pageNumber(query.page, 1, 1000000);
            const limit = pageNumber(query.limit, 25, 100);
            const status = query.status ?? null;
            requirePayment([null,"legacy","recorded","confirmed","voided","reversed"].includes(status),
                400, "Invalid receipt status");
            const saleId = query.saleId === undefined ? null : identifier(query.saleId);
            return repo.history({ page, limit, offset:(page-1)*limit }, saleId, status);
        });
    }

    details(actor, id) {
        return this.#read(actor, async repo => {
            const payment = await repo.details(identifier(id));
            requirePayment(payment, 404, "Payment unavailable");
            return payment;
        });
    }

    receipt(actor, id) {
        return this.#read(actor, async repo => {
            const payment = await repo.details(identifier(id), true);
            requirePayment(payment, 404, "Receipt unavailable");
            const { id:transactionId, saleId, branchId, receivedBy, confirmedAt, amount, allocations } = payment;
            return { type:"payment", transactionId, saleId, branchId, receivedBy, confirmedAt, amount,
                lines:allocations };
        });
    }

    balance(actor, query = {}) {
        return this.#read(actor, async (repo, scope) => {
            filters(query, scope.employeeId ? [] : scope.branchId ? ["operatorId"] : ["branchId","operatorId"]);
            const branchId = scope.branchId ?? identifier(query.branchId);
            const operatorId = scope.employeeId ?? identifier(query.operatorId);
            requirePayment(await repo.operator(branchId, operatorId), 404, "Operator unavailable");
            return { branchId, operatorId, amount:await repo.custody(branchId, operatorId) };
        });
    }
}
