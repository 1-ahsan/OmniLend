import CalendarOperation from "./CalendarOperation.js";
import AttendancePolicy from "../../../domain/entities/AttendancePolicy.js";
import { check } from "../../../domain/entities/Designation.js";
import { id, keys } from "../../validators/DesignationValidator.js";
import { date } from "../../validators/CalendarValidator.js";

export default class PublishAttendancePolicy extends CalendarOperation {
    execute(user, body, policyId) {
        return this.run(user, true, async (actor, today, client) => {
            keys(body, ["officeStart", "officeEnd", "workingDays", "timezone", "graceMinutes", "effectiveFrom"]);
            const [prior] = policyId
                ? await this.calendar.policies(actor.tenantId, { policyId: id(policyId) }, client) : [];
            check(!policyId || prior, 404, "Attendance policy not found");
            const data = new AttendancePolicy({ timezone: prior?.timezone, ...body });
            const from = date(data.effectiveFrom);
            const local = await this.calendar.localToday(data.timezone, client);
            check(prior ? from > today && from > local : from >= local,
                409, "Cannot backdate a policy or replace an effective business day");
            const row = await this.calendar.publish(actor, data, prior, client);
            return this.record(actor, prior ? "updated" : "created", prior ?? null, row, client);
        });
    }
}
