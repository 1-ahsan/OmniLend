import { check } from "../../../domain/entities/Designation.js";

export default class CalendarOperation {
    constructor(resource, { calendar, designations, service, unitOfWork, audit, notifications }) {
        this.resource = resource;
        this.calendar = calendar;
        this.designations = designations;
        this.service = service;
        this.unitOfWork = unitOfWork;
        this.audit = audit;
        this.notifications = notifications;
    }

    async run(user, write, operation) {
        try {
            return await this.unitOfWork.execute(async client => {
                const actor = write
                    ? await this.service.writeActor(user, this.resource, "manage", client)
                    : await this.designations.actor(user, "view", client, this.resource);
                check(!write || actor.owner, 403, "Owner required");
                const today = await this.service.getTenantBusinessDate(actor.tenantId, null, client);
                return operation(actor, today, client);
            });
        } catch (error) {
            if (error.code === "23P01") check(false, 409, "Attendance policies cannot overlap");
            if (error.constraint === "uq_active_holiday") check(false, 409, "Holiday already declared");
            if (error.constraint === "attendance_version_dates") check(false, 409, "Invalid attendance boundary");
            const calendarCheck = error.code === "23514" && (!error.table ||
                ["attendance_policies", "attendance_policy_working_days", "organization_holidays"].includes(error.table));
            if (error.code === "22023" || calendarCheck) check(false, 400, "Invalid calendar settings");
            throw error;
        }
    }

    async record(actor, action, before, row, client, details = {}) {
        const event = { tenantId: actor.tenantId, entityType: this.resource, entityId: row.id };
        const type = this.resource + "." + action;
        const metadata = { important: true, effectiveDate: row.effective_from ?? row.holiday_date, ...details };
        await this.audit.log({ ...event, action: type, userId: actor.id, oldValues: before, newValues: row, metadata }, client);
        const recipientUserIds = await this.calendar.recipients(actor.tenantId, this.resource, client);
        if (this.resource === "attendance-policy") {
            recipientUserIds.push(...await this.designations.owners(actor.tenantId, client));
        }
        if (recipientUserIds.length) {
            const label = this.resource === "holiday" ? "Organization holiday" : "Attendance policy";
            await this.notifications.notifyMany({ ...event, type, actorUserId: actor.id, recipientUserIds,
                title: label + " " + action, message: label + " " + action + " for " + metadata.effectiveDate + ".",
                metadata: { important: true } }, client);
        }
        return row;
    }

    visible(actor, row) {
        check(row, 404, "Calendar entry not found");
        if (actor.owner) return row;
        const { created_by, cancelled_by, cancellation_reason, ...operational } = row;
        return operational;
    }
}
