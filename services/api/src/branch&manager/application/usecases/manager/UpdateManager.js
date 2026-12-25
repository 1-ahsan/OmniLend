export class UpdateManager {
    constructor(update, managers) {
        this.update = update;
        this.managers = managers;
    }

    async execute(managerId, user, data) {
        return this.update.execute(user,managerId,data,null,true,
            this.managers.mutationResponse(user, managerId));
    }
}
