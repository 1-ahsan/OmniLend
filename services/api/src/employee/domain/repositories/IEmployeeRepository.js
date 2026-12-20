export default class IEmployeeRepository {
    async actor(user, permission, client, worker) { throw new Error("Implement actor"); }
    async list(actor, filters, client) { throw new Error("Implement list"); }
    async create(actor, data, client) { throw new Error("Implement create"); }
    async update(actor, row, changes, client) { throw new Error("Implement update"); }
    async recordChanges(actor, old, row, policy, reason, client, effectiveAt) { throw new Error("Implement recordChanges"); }
    async history(actor, row, kind, client) { throw new Error("Implement history"); }
    async recipients(tenant, branches, client) { throw new Error("Implement recipients"); }
    async find(actor, employeeId, client, lock) { throw new Error("Implement find"); }
    async changeBranch(actor, row, previous, reason, client, effectiveAt) { throw new Error("Implement changeBranch"); }
    async recordStatus(actor, row, previous, reason, client) { throw new Error("Implement recordStatus"); }
}
