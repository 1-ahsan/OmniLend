import CalendarOperation from "./CalendarOperation.js";
import { id } from "../../validators/DesignationValidator.js";
import { resetOptions } from "../../validators/PolicyValidator.js";
import { check } from "../../../domain/entities/Designation.js";

export default class ResetAttendancePolicy extends CalendarOperation {
    execute(user, policyId, body = {}) {
        return this.run(user, true, async (actor, today, client) => {
            const { scheduled, reason } = resetOptions(body);
            const tenant = actor.tenantId;
            const options = { policyId: id(policyId) };
            const [prior] = await this.calendar.policies(tenant, options, client);
            check(prior, 404, "Attendance policy not found");
            if (prior.reset_mode) {
                check(prior.reset_mode === scheduled, 409, "Reset already completed with different options");
                const result = await this.service.effectiveAttendance(tenant, prior.effective_to, client);
                return { ...result, changed: false, cancelledPolicyIds: [] };
            }
            const cancelledPolicyIds = await this.calendar.resetAttendance(actor, prior, today, scheduled, client);
            const [closed] = await this.calendar.policies(tenant, options, client);
            const result = await this.service.effectiveAttendance(tenant, closed.effective_to, client);
            const local = await this.calendar.localToday(result.policy.timezone, client);
            check(closed.effective_to > local, 409, "The incoming timezone has already reached the reset date");
            await this.record(actor, "reset", prior, closed, client, {
                effectiveDate: closed.effective_to, scheduled, reason, cancelledPolicyIds,
                source: result.source, effectivePolicyId: result.policy.id
            });
            return { ...result, changed: true, cancelledPolicyIds };
        });
    }
}
