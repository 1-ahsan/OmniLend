import Designation, { check } from "../../../domain/entities/Designation.js";
import { id } from "../../validators/DesignationValidator.js";

export default class DesignationOperation {
    constructor(repository, unitOfWork, audit, notifications, service) {
        this.service = service;
        this.repository = repository;
        this.unitOfWork = unitOfWork;
        this.audit = audit;
        this.notifications = notifications;
    }

    async run(user, action, operation) {
        try {
            return await this.unitOfWork.execute(async client => {
                const actor = action === "view" ? await this.repository.actor(user, action, client)
                    : await this.service.writeActor(user, "designation", action, client);
                check(actor.owner || actor.branchId || action === "view", 403, "Assigned branch required");
                return operation(actor, client);
            });
        } catch (error) {
            if (error.code === "23505" && error.constraint?.startsWith("uq_designation_")) {
                check(false, 409, "Designation name already exists in this scope");
            }
            throw error;
        }
    }

    async change(user, designationId, action, changes) {
        return this.run(user, action, async (actor, client) => {
            const before = await this.repository.find(actor, id(designationId), client, true);
            Designation.assertEditable(actor, before);
            const { name = before.name, active = before.is_active } = changes;
            if (name === before.name && active === before.is_active) return before;
            const row = await this.repository.change(actor, before, name, active, client);
            return this.record(actor, action, before, row, client);
        });
    }

    async record(actor, action, before, row, client) {
        const event = { tenantId: actor.tenantId, entityType: "employee_designation", entityId: row.id };
        const type = "designation." + action;
        await this.audit.log({ ...event, userId: actor.id, branchId: row.branch_id,
            action: type, oldValues: before, newValues: row }, client);
        if (!actor.owner) {
            const recipientUserIds = await this.repository.owners(actor.tenantId, client);
            check(recipientUserIds.length, 409, "No active owner available for notification");
            const verb = { create: "created", update: "renamed", deactivate: "deactivated", reactivate: "reactivated" };
            await this.notifications.notifyMany({ ...event, actorUserId: actor.id, recipientUserIds, type,
                title: "Branch designation " + verb[action],
                message: "A manager " + verb[action] + " a branch designation." }, client);
        }
        return row;
    }
}
