export default class DeleteInstallmentPlan {
    async execute({ repository, plan, client, log, fail }) {
        if (await repository.used(plan, client)) {
            fail(409, "Plan is in use.");
        }
        if (plan.approvalStatus === "approved") {
            fail(409, "Approved plans cannot be deleted.");
        }
        await repository.delete(plan, client);
        await log("deleted", plan, null, { important: true });
        return plan;
    }
}
