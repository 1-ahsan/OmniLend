export default class CreateManager {
    constructor(create, managers) {
        this.create = create;
        this.managers = managers;
    }

    async execute({ tenantId, password, ...data }, user) {
        return this.create.execute(user,null,data,null,true,
            this.managers.mutationResponse(user, null, true));
    }
}
