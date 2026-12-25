import CalendarOperation from "./CalendarOperation.js";
import { id, keys } from "../../validators/DesignationValidator.js";
import { date, pagination } from "../../validators/CalendarValidator.js";
import { check } from "../../../domain/entities/Designation.js";

export default class ReadHolidays extends CalendarOperation {
    execute(user, query, holidayId) {
        return this.run(user, false, async (actor, today, client) => {
            if (holidayId) {
                keys(query, []);
                const [row] = await this.calendar.holidays(actor.tenantId, {
                    holidayId: id(holidayId), cancelled: actor.owner, from: actor.owner ? null : today
                }, client);
                return this.visible(actor, row);
            }
            const page = pagination(query, ["from", "to", "includeCancelled"]);
            check([undefined, "true", "false"].includes(query.includeCancelled), 400, "Invalid cancellation filter");
            const cancelled = query.includeCancelled === "true";
            check(!cancelled || actor.owner, 403, "Owner required");
            let from = query.from === undefined ? null : date(query.from);
            const to = query.to === undefined ? null : date(query.to);
            check(!from || !to || from <= to, 400, "Invalid date range");
            if (!actor.owner && (!from || from < today)) from = today;
            const rows = await this.calendar.holidays(actor.tenantId, { ...page, from, to, cancelled }, client);
            return { ...page, items: rows.map(row => this.visible(actor, row)) };
        });
    }
}
