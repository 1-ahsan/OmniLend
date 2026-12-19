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
                if (write) await this.service.lockTenant(user.tenantId, client);
                const actor = await this.designations.actor(user, write ? "manage" : "view", client, this.resource);
                check(!write || actor.owner, 403, "Owner required");
                const today = await this.service.getTenantBusinessDate(actor.tenantId, null, client);
                return operation(actor, today, client);
            });
        } catch (error) {
            if (error.code === "23P01") check(false, 409, "Attendance policies cannot overlap");
            if (error.constraint === "uq_active_holiday") check(false, 409, "Holiday already declared");
            if (error.code === "22023" || error.code === "23514") check(false, 400, "Invalid calendar settings");
            throw error;
        }
    }

    async record(actor, action, before, row, client) {
        const event = { tenantId: actor.tenantId, entityType: this.resource, entityId: row.id };
        const type = this.resource + "." + action;
        const metadata = { important: true, effectiveDate: row.effective_from ?? row.holiday_date };
        await this.audit.log({ ...event, action: type, userId: actor.id, oldValues: before, newValues: row, metadata }, client);
        const recipientUserIds = await this.calendar.recipients(actor.tenantId, this.resource, client);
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
