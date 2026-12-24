import { randomUUID } from "node:crypto";
import { Person, check, uuid, fields } from "../../domain/Person.js";

export class ResolvePerson {
    constructor(repository,audit) {
        this.repository = repository;
        this.audit = audit;
    }

    async execute(actor,input,keys,client) {
        await this.repository.checkKeys(keys.checks(),client,true);
        if (input?.personId !== undefined) {
            fields(input,["personId","version"]);
            const row = await this.repository.find(actor.tenantId,{id:uuid(input.personId)},client);
            check(row && input.version === row.version,409,"Identity review required");
            keys.open(actor.tenantId,row);
            return row.id;
        }
        const person = new Person(input);
        const lookup = keys.lookup(actor.tenantId,person.cnic);
        const row = await this.repository.find(actor.tenantId,{lookup},client);
        if (row) {
            check(person.matches({...row,cnic:keys.open(actor.tenantId,row)}),409,"Identity review required");
            return row.id;
        }
        const id = randomUUID();
        await this.repository.insert(actor,id,person,keys.seal(actor.tenantId,id,person.cnic),keys.version,lookup,client);
        await this.audit.log({tenantId:actor.tenantId,userId:actor.id,branchId:actor.branchId,
            entityType:"person",entityId:id,action:"person.created"},client);
        return id;
    }
}
