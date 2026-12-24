export default class IInstallmentPlanRepository {
    async actor(tenantId, userId, action, client) { throw new Error("Not implemented"); }
    async listPending(actor, client, pagination) { throw new Error("Not implemented"); }
    async list(productId, actor, client) { throw new Error("Not implemented"); }
    async find(id, tenantId, client, lock = false) { throw new Error("Not implemented"); }
    async used(plan, client) { throw new Error("Not implemented"); }
    async create(productId, actor, data, client) { throw new Error("Not implemented"); }
    async update(plan, data, client) { throw new Error("Not implemented"); }
    async decide(plan, approverId, reason, client) { throw new Error("Not implemented"); }
    async delete(plan, client) { throw new Error("Not implemented"); }
}
