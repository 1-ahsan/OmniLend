export default class ManagerLifecycle {
    constructor(operations) { this.operations = operations; }

    async execute(actor, managerId, action) {
        if (!["deactivate","reactivate","reset-password"].includes(action)) {
            throw Object.assign(new Error("Invalid manager operation"), { statusCode: 400 });
        }
        return this.operations[action].execute(actor,managerId,{},null,true);
    }
}
