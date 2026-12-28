export default class UpdateInstallmentPlan {
    async execute({ repository, product, actor, plan, data, client, log, fail }) {
        const hasFinancialChanges = ["baseAmount", "monthlyInstallment", "noOfInstallments"]
            .some(key => data[key] !== plan[key]);

        if (plan.approvalStatus === "approved" || await repository.used(plan, client)) {
            if (!product.isActive) {
                fail(409, "Cannot copy a plan for an inactive product.");
            }
            const copy = await repository.create(product.id, actor, data, client);
            await log("created", null, copy, { copiedFrom: plan.id });
            await log("updated", plan, copy, { copiedFrom: plan.id, important: hasFinancialChanges });
            return { ...copy, copiedFrom: plan.id };
        }

        const updated = await repository.update(plan, data, client);
        await log("updated", plan, updated, { important: hasFinancialChanges });
        return updated;
    }
}
