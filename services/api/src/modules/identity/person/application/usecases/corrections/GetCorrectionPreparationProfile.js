import { check,profile,uuid } from "../../../domain/Person.js";

export class GetCorrectionPreparationProfile {
    constructor(audit) { this.audit = audit; }

    async execute({actor,people,client,authorize,protect},{id}) {
        check(actor.role==="DATA_OPERATOR",403,"Operator required");
        await authorize("create");
        const [person] = await people.lockPeople(actor.tenantId,[uuid(id)],client,true);
        const keys = await protect(false);
        const result = profile(person,keys.open(actor.tenantId,person));
        await this.audit.log({tenantId:actor.tenantId,branchId:actor.branchId,userId:actor.id,
            entityType:"person",entityId:person.id,action:"person.correction_preparation_viewed",
            metadata:{personVersion:person.version}},client);
        return result;
    }
}
