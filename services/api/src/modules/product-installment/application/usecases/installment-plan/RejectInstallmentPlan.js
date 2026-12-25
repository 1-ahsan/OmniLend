export default class RejectInstallmentPlan {
    async execute({ repository, plan, reason, client, log, fail }) {
        if (typeof reason !== "string" || !reason.trim()) {
            fail(400, "Rejection reason required.");
        }
        const rejected = await repository.decide(plan, null, reason.trim(), client);
        await log("rejected", plan, rejected);
        return rejected;
    }
}
