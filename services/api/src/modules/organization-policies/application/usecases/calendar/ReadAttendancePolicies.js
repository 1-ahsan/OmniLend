import CalendarOperation from "./CalendarOperation.js";
import { check } from "../../../domain/entities/Designation.js";
import { id, keys } from "../../validators/DesignationValidator.js";
import { date, pagination } from "../../validators/CalendarValidator.js";

export default class ReadAttendancePolicies extends CalendarOperation {
    execute(user, query, target) {
        return this.run(user, false, async (actor, today, client) => {
            if (target === "effective") {
                keys(query, actor.owner ? ["at"] : []);
                const day = query.at === undefined ? today : date(query.at);
                const result = await this.service.effectiveAttendance(actor.tenantId, day, client);
                return { ...result, policy: this.visible(actor, result.policy) };
            }
            if (target === "current") {
                keys(query, []);
                return this.visible(actor, await this.service.getAttendancePolicy(actor.tenantId, today, client));
            }
            if (target) {
                keys(query, []);
                const [row] = await this.calendar.policies(actor.tenantId,
                    { policyId: id(target), date: actor.owner ? null : today }, client);
                return this.visible(actor, row);
            }
            const page = pagination(query, ["history", "at"]);
            check([undefined, "true", "false"].includes(query.history), 400, "Invalid history filter");
            const history = query.history === "true";
            check(actor.owner || (!history && query.at === undefined), 403, "Owner required");
            const day = query.at !== undefined ? date(query.at) : history ? null : today;
            const rows = await this.calendar.policies(actor.tenantId, { ...page, date: day }, client);
            return { ...page, items: rows.map(row => this.visible(actor, row)) };
        });
    }
}
