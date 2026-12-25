import CalendarOperation from "./CalendarOperation.js";
import Holiday from "../../../domain/entities/Holiday.js";
import { id, keys } from "../../validators/DesignationValidator.js";
import { check } from "../../../domain/entities/Designation.js";

export default class CancelHoliday extends CalendarOperation {
    execute(user, body, holidayId) {
        return this.run(user, true, async (actor, today, client) => {
            keys(body, ["cancellationReason"]);
            const reason = Holiday.text(body.cancellationReason);
            const [prior] = await this.calendar.holidays(actor.tenantId,
                { holidayId: id(holidayId), cancelled: true }, client);
            check(prior, 404, "Holiday not found");
            check(prior.holiday_date >= today, 409, "Cannot cancel past holidays");
            const row = await this.calendar.cancel(actor, prior.id, reason, client);
            return this.record(actor, "cancelled", prior, row, client);
        });
    }
}
