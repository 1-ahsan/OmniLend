export default class ICalendarRepository {
    async businessDate(tenant, instant, client) { throw new Error("Implement businessDate"); }
    async localToday(zone, client) { throw new Error("Implement localToday"); }
    async atLocalTime(date, zone, start, end, grace, client) { throw new Error("Implement atLocalTime"); }
    async policies(tenant, { date, policyId, page = 1, limit = 1 }, client) { throw new Error("Implement policies"); }
    async resetAttendance(actor, prior, today, scheduled, client) { throw new Error("Implement resetAttendance"); }
    async publish(actor, data, prior, client) { throw new Error("Implement publish"); }
    async holidays(tenant, { holidayId, from, to, cancelled = false, page = 1, limit = 1 }, client) { throw new Error("Implement holidays"); }
    async createHoliday(actor, data, client) { throw new Error("Implement createHoliday"); }
    async cancel(actor, holidayId, reason, client) { throw new Error("Implement cancel"); }
    async recipients(tenant, resource, client) { throw new Error("Implement recipients"); }
}
