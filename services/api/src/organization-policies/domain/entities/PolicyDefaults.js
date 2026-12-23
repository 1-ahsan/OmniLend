export const sources = Object.freeze({
    system: "system", tenant: "tenant", branch: "branch", designation: "designation"
});

export const systemSalary = Object.freeze({
    id: null, min_salary: "0.00", max_salary: null, source: sources.system, configured: false
});

export const systemManagerLimit = Object.freeze({
    id: null, max_active_managers: null, source: sources.system, configured: false
});

export const systemAttendance = Object.freeze({
    id: null, source: sources.system, configured: false, timezone: "Asia/Karachi",
    office_start: null, office_end: null, working_days: null, grace_minutes: null,
    schedule_enforced: false
});

export const systemBonus = Object.freeze({
    source: sources.system, configured: false, policies: Object.freeze([])
});
