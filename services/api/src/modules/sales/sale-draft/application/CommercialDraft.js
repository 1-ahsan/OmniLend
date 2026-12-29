import { check, fields, uuid } from "../../../identity/person/domain/Person.js";
import { savedQuote } from "../domain/CommercialDraft.js";

export class CommercialDraft {
    constructor(quotation,audit) {
        this.quotation = quotation;
        this.audit = audit;
    }

    async read({repo},{id,query}) {
        fields(query,[]);
        const draft = await repo.find(uuid(id),false);
        check(draft,404,"Draft unavailable");
        const terms = await repo.commercial(draft.id);
        const {mode,months,requestedDownPayment,items} = terms;
        return {id:draft.id,version:draft.version,mode,months,requestedDownPayment,items,
            quote:savedQuote(terms,items)};
    }

    async authorizeReplay({actor,client},input) {
        if (input.items.length) await this.quotation.authorizeDraftEdit(actor,client);
    }

    async write({actor,repo,keys,client},current,input,key,fingerprint) {
        const {id,version} = current;
        let quote = null;
        if (input.items.length) {
            quote = await this.quotation.prepareDraftEdit(actor,input,client,id);
            check(await repo.activeProducts(input.items),409,"Product unavailable");
        }
        const profiles = [];
        for (const row of await repo.participants(id)) {
            if (row.personId) continue;
            const scope = v => [actor.tenantId,id,v,row.position,row.lookup.toString("hex")];
            const profile = keys.reveal(scope(version),row);
            profiles.push({position:row.position,encrypted:keys.protect(scope(version+1),profile),
                encryptionVersion:keys.version});
        }
        const saved = await repo.saveCommercial(id,input,quote,profiles,key,fingerprint);
        await this.log(actor,id,input.items.length ? "draft.commercial_saved" : "draft.commercial_cleared",
            version,saved.version,client);
        return saved;
    }

    async log(actor,id,action,version,next,client) {
        await this.audit.log({tenantId:actor.tenantId,branchId:actor.branchId,userId:actor.id,
            entityType:"sale_draft",entityId:id,action,oldValues:{version},
            newValues:next ? {version:next} : null},client);
    }
}
