import PolicyOperation from "./PolicyOperation.js";
import { input } from "../../validators/PolicyValidator.js";
import { check } from "../../../domain/entities/Designation.js";

export default class PublishPolicy extends PolicyOperation {
    execute(user, body, policyId) {
        return this.run(user, true, async (actor, client) => {
            const data = input(this.salary, body, !policyId);
            const previous = policyId ? await this.find(actor, policyId, client) : null;
            const scope = previous ? (this.salary ? previous.designation_id : previous.branch_id) : data.scopeId;
            let branch = null;
            if (this.salary && scope) {
                const designation = await this.designations.find(actor, scope, client);
                check(designation.is_active, 409, "Inactive designation");
                branch = designation.branch_id;
            }
            if (!this.salary) {
                branch = scope;
                if (branch) await this.designations.requireBranch(actor.tenantId, branch, client);
                await this.service.checkManagerCount(actor.tenantId, branch, data.maxActiveManagers, client);
            }
            const at = data.at == null ? await this.repository.now(client)
                : await this.service.resolveSalaryInstant(actor.tenantId, data.at, client);
            if (previous) await this.repository.close(this.salary, actor.tenantId, previous.id, at, client);
            const row = await this.repository.insert(this.salary, actor, scope, data, at, client);
            await this.record(actor, branch, previous, row, at, client);
            return row;
        });
    }

    async record(actor, branch, previous, row, at, client, reset) {
        const operation = reset ? "reset" : !row ? "removed" : previous ? "updated" : "created";
        const action = this.resource + "." + operation;
        const { effectivePolicy, ...details } = reset ?? {};
        const event = { tenantId: actor.tenantId, entityType: this.resource, entityId: (row ?? previous).id };
        await this.audit.log({ ...event, userId: actor.id, branchId: branch, action,
            oldValues: previous, newValues: effectivePolicy ?? row,
            metadata: { important: true, effectiveFrom: at, ...details } }, client);
        const recipientUserIds = await this.repository.recipients(actor.tenantId, branch, this.resource, client);
        if (recipientUserIds.length) {
            await this.notifications.notifyMany({ ...event, actorUserId: actor.id, recipientUserIds,
                type: action, title: this.salary ? "Salary policy changed" : "Manager limit changed",
                message: "Review your applicable organization policies.", metadata: { important: true } }, client);
        }
    }
}
