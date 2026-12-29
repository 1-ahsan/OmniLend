import { check,uuid } from "../../../identity/person/domain/Person.js";
import { commercialInput } from "../domain/CommercialDraft.js";
import { receipt,snapshot,validateDraft } from "../domain/SaleDraft.js";

export class WriteSaleDraft {
    constructor(participants,audit,participation,commercial) {
        this.commercial = commercial;
        this.participation = participation;
        this.participants = participants;
        this.audit = audit;
    }

    async execute(context,{action,id,body,key,commercial}) {
        const {actor,repo,keys,client} = context;
        const creating = action==="create";
        const inputs = commercial ? commercialInput(body,key) : validateDraft(action,body,key);
        if (!creating) uuid(id);
        const requestKey = keys.digest("key",actor.tenantId,actor.branchId,key);
        const fingerprint = keys.digest("request",actor.tenantId,commercial ? "commercial" : action,id,body);
        const replay = await repo.replay(requestKey);
        if (replay) {
            if (commercial) await this.commercial.authorizeReplay(context,inputs);
            check(replay.fingerprint.equals(fingerprint),409,"Idempotency key conflict");
            return receipt(replay);
        }
        const current = creating ? null : await repo.find(id,true);
        if (!creating) {
            if (!current && action==="discard") {
                check(!await repo.consumed(id),409,"Draft already approved");
                return;
            }
            check(current,404,"Draft unavailable");
            check(current.version===body.version,409,"Draft version changed");
        }
        if (action==="discard") {
            const hadTerms = await repo.discard(id);
            if (hadTerms) await this.commercial.log(actor,id,"draft.discarded",current.version,null,client);
            return;
        }
        if (commercial) return receipt(await this.commercial.write(context,current,inputs,requestKey,fingerprint));

        const draftId = current?.id ?? crypto.randomUUID();
        const rows = await this.participants.resolve(context,draftId,(current?.version ?? 0)+1,inputs);
        const previous = current ? await repo.participants(draftId) : [];
        await this.participation.assertDraftMutationAllowed(actor,previous,rows,current?.id,client);
        const oldValues = current ? snapshot(current.version,previous) : null;
        const saved = await repo.save(draftId,rows,requestKey,fingerprint,creating);
        await this.audit.log({tenantId:actor.tenantId,branchId:actor.branchId,actorUserId:actor.id,
            entityType:"sale_draft",entityId:draftId,action:creating ? "draft.created" : "draft.updated",
            oldValues,newValues:snapshot(saved.version,rows)},client);
        return receipt(saved);
    }
}
