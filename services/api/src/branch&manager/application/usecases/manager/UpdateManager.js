export class UpdateManager {
    constructor(update) { this.update = update; }

    async execute(managerId, user, data) {
        return this.update.execute(user,managerId,data,null,true);
    }
}
