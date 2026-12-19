export default class ApproveInstallmentPlan {
    async execute({ repository, actor, plan, client, log }) {
        const approved = await repository.decide(plan, actor.userId, null, client);
        await log("approved", plan, approved);
        return approved;
    }
}
