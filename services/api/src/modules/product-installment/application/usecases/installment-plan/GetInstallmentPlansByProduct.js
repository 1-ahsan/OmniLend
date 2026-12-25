export default class GetInstallmentPlansByProduct {
    async execute({ repository, product, actor, client }) {
        return repository.list(product.id, actor, client);
    }
}
