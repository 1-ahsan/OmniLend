export default class GetPendingInstallmentPlans {
    async execute({ repository, actor, client, filters = {} }) {
        const { actionable = "false", page = "1", limit = "20" } = filters;
        if (!["true", "false"].includes(actionable) ||
            ![page, limit].every(n => typeof n === "string" && /^[1-9]\d{0,8}$/.test(n)) || Number(limit) > 100) {
            throw Object.assign(new Error("Invalid pending plan filters."), { statusCode: 400 });
        }
        if (actionable === "true" && !actor.canApprove) {
            throw Object.assign(new Error("Access denied."), { statusCode: 403 });
        }
        const pagination = filters.page !== undefined || filters.limit !== undefined
            ? { page: Number(page), limit: Number(limit) } : null;
        const result = await repository.listPending(actor, client, pagination);
        if (pagination) {
            result.pagination = { ...pagination, total: result.totalPending,
                totalPages: Math.ceil(result.totalPending / pagination.limit) };
        }
        return result;
    }
}
