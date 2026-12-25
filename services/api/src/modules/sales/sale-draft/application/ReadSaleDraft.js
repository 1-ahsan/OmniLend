import { check,fields,uuid } from "../../../identity/person/domain/Person.js";
import { receipt } from "../domain/SaleDraft.js";

const summary = row => ({...row,...receipt(row)});

export class ReadSaleDraft {
    constructor(participants,audit) {
        this.participants = participants;
        this.audit = audit;
    }

    async execute(context,{id,query}) {
        const {actor,repo,client} = context;
        if (!id) {
            fields(query,["limit","page"]);
            const limit = Number(query.limit ?? 20), page = Number(query.page ?? 1);
            check(Number.isInteger(limit) && limit>0 && limit<=100 && Number.isSafeInteger(page) && page>0);
            return (await repo.list(limit,(page-1)*limit)).map(summary);
        }
        fields(query,[]);
        const draft = await repo.find(uuid(id),false);
        check(draft,404,"Draft unavailable");
        const profiles = await this.participants.read(context,draft);
        if (actor.role==="MANAGER") {
            await this.audit.log({tenantId:actor.tenantId,branchId:draft.branchId,actorUserId:actor.id,
                entityType:"sale_draft",entityId:draft.id,action:"draft.viewed",newValues:{version:draft.version}},client);
        }
        return {...summary(draft),...profiles};
    }
}
