export default class CreateManager {
    constructor(create) { this.create = create; }

    async execute({ tenantId, password, ...data }, user) {
        return this.create.execute(user,null,data,null,true);
    }
}
