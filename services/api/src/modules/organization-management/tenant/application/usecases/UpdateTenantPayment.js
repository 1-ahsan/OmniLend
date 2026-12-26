import { createHash } from "node:crypto";
import { date } from "../../../../../shared/validation/workforceInputs.js";
import { check } from "../../../../../shared/validation/references.js";
import { tenantId } from "../validators/TenantValidator.js";

export default class UpdateTenantPayment {
    constructor(tenantRepository, unitOfWork, tenantAudit) {
        this.unitOfWork = unitOfWork;
        this.tenantAudit = tenantAudit;
        this.tenantRepository = tenantRepository;
    }

    async execute(id, paymentData, actor, key) {
        tenantId(id);

        return this.unitOfWork.execute(async client => {
            const tenant = await this.tenantRepository.lockForMutation(id, client);

            check(tenant, 404, "Tenant not found");

            let requestHash = null;
            if (key !== undefined) {
                check(typeof key === "string" && /^[!-~]{1,100}$/.test(key), 400, "Invalid Idempotency-Key");
                const payload = JSON.stringify(paymentData ?? null, (_, value) => {
                    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
                    return Object.fromEntries(Object.keys(value).sort().map(field => [field, value[field]]));
                });
                requestHash = createHash("sha256").update(payload).digest("hex");
                const replay = await this.tenantRepository.findPaymentReplay(id, key, client);
                if (replay) {
                    check(replay.requestHash === requestHash, 409, "Idempotency-Key already used for another payment");
                    return replay.responseData;
                }
            }

            const { amount, paymentDate, newDueDate } = paymentData ?? {};
            check(Number.isFinite(amount) && amount > 0, 400, "Payment amount must be greater than zero");
            check(amount < 1e10 && Number(amount.toFixed(2)) === amount,
                400, "Amount must fit NUMERIC(12,2) without rounding");
            date(paymentDate);
            date(newDueDate);
            // pg returns DATE at local midnight. Compare calendar days in the same zone.
            const current = tenant.subscriptionDue;
            const due = current instanceof Date
                ? Date.UTC(current.getFullYear(), current.getMonth(), current.getDate())
                : Date.parse(current);
            check(!current || Date.parse(newDueDate) > due,
                409, "New due date must be later than the current due date");

            const updated = await this.tenantRepository.updatePayment(id, paymentData, client);
            check(updated, 409, "Tenant changed during the operation");
            const paymentId = await this.tenantRepository.insertPayment({
                tenantId: tenant.id, actorId: actor.id, amount: amount.toFixed(2), paymentDate,
                previousDueDate: current, newDueDate, key, requestHash, responseData: key ? updated : null
            }, client);
            await this.tenantAudit.record("tenant.subscription_payment_recorded", actor, tenant, updated,
                client, { paymentId, amount: amount.toFixed(2), paymentDate });
            return updated;
        });
    }
}
