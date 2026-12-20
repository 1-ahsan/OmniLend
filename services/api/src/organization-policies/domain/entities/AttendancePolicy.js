import { check } from "./Designation.js";

function minutes(time) {
    check(typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time), 400, "Expected HH:MM");
    return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

export default class AttendancePolicy {
    constructor(data) {
        const { officeStart, officeEnd, graceMinutes, workingDays, timezone = "Asia/Karachi", effectiveFrom } = data;
        const duration = minutes(officeEnd) - minutes(officeStart);
        check(Number.isInteger(graceMinutes) && graceMinutes >= 0 && graceMinutes < duration,
            400, "Grace cutoff must precede same-day closing");
        check(Array.isArray(workingDays) && workingDays.length > 0 && workingDays.length <= 7
            && workingDays.every(day => Number.isInteger(day) && day >= 1 && day <= 7)
            && new Set(workingDays).size === workingDays.length, 400, "Expected distinct ISO weekdays 1–7");
        check(typeof timezone === "string" && /^(UTC|[A-Za-z_]+\/[A-Za-z0-9_+/-]+)$/.test(timezone),
            400, "Expected an IANA timezone");
        try {
            new Intl.DateTimeFormat("en", { timeZone: timezone });
        } catch {
            check(false, 400, "Unknown timezone");
        }
        Object.assign(this, { officeStart, officeEnd, graceMinutes, workingDays, timezone, effectiveFrom });
    }

    static arrival(schedule, instant) {
        if (schedule.schedule_enforced === false) return null;
        check(schedule.isWorkingDay, 409, "Attendance closed for this date");
        return instant <= schedule.cutoff ? "present" : "late";
    }
}
