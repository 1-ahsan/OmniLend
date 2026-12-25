export default class CreateInstallmentPlan {
    async execute({ repository, product, actor, data, client, log, fail }) {
        if (!product.isActive) {
            fail(409, "Product is inactive.");
        }
        const created = await repository.create(product.id, actor, data, client);
        await log("created", null, created);
        if (actor.role === "data_operator") {
            return created;
        }
        if (!actor.canApprove) {
            fail(403, "Approval permission required.");
        }
        const approved = await repository.decide(created, actor.userId, null, client);
        await log("approved", created, approved, { automatic: true });
        return approved;
    }
}
