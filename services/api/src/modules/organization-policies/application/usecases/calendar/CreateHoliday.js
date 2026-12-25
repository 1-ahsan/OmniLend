import CalendarOperation from "./CalendarOperation.js";
import Holiday from "../../../domain/entities/Holiday.js";
import { keys } from "../../validators/DesignationValidator.js";
import { date } from "../../validators/CalendarValidator.js";
import { check } from "../../../domain/entities/Designation.js";

export default class CreateHoliday extends CalendarOperation {
    execute(user, body) {
        return this.run(user, true, async (actor, today, client) => {
            keys(body, ["name", "description", "holidayDate"]);
            const holiday = new Holiday(body);
            check(date(holiday.holidayDate) >= today, 409, "Cannot declare past holidays");
            const row = await this.calendar.createHoliday(actor, holiday, client);
            return this.record(actor, "created", null, row, client);
        });
    }
}
