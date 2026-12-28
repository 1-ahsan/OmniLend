export default class CreateInstallmentPlan {
    async execute({ repository, product, actor, data, client, log, fail }) {
        if (!product.isActive) {
            fail(409, "Product is inactive.");
        }
        const created = await repository.create(product.id, actor, data, client);
        await log("created", null, created);
        return created;
    }
}
