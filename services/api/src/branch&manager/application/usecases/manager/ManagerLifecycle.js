export default class ManagerLifecycle {
    constructor(operations, managers) {
        this.operations = operations;
        this.managers = managers;
    }

    async execute(actor, managerId, action) {
        if (!["deactivate","reactivate","reset-password"].includes(action)) {
            throw Object.assign(new Error("Invalid manager operation"), { statusCode: 400 });
        }
        return this.operations[action].execute(actor,managerId,{},null,true,
            this.managers.mutationResponse(actor, managerId, action !== "deactivate"));
    }
}
