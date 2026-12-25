import { check } from "./Designation.js";

export default class Holiday {
    static text(value, length = 500) {
        check(typeof value === "string" && value.trim() && value.length <= length && !value.includes("\0"),
            400, "Invalid holiday text");
        return value.trim();
    }

    constructor({ name, holidayDate, description }) {
        this.name = Holiday.text(name, 120);
        this.holidayDate = holidayDate;
        this.description = description == null ? null : Holiday.text(description);
    }
}
