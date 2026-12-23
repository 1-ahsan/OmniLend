export default class GetPendingInstallmentPlans {
    async execute({ repository, actor, client }) {
        const plans = await repository.listPending(actor, client);
        return { totalPending: plans.length, plans };
    }
}
