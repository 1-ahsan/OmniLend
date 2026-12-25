import { check,masked,profile } from "../../domain/Person.js";

export class GetPersonById {
    constructor(repository,audit) {
        this.repository = repository;
        this.audit = audit;
    }

    async execute(actor,id,keys,client) {
        const row = await this.repository.find(actor.tenantId,{id},client);
        check(row,404,"Person not found");
        if (!keys) return {...masked(row),version:row.version};
        const result = profile(row,keys.open(actor.tenantId,row));
        await this.audit.log({tenantId:actor.tenantId,userId:actor.id,branchId:actor.branchId,
            action:"person.sensitive_viewed",entityType:"person",entityId:id},client);
        return result;
    }
}
