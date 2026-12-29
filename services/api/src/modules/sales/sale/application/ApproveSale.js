import { randomUUID } from "node:crypto";
import { check,fields,uuid } from "../../../identity/person/domain/Person.js";
import { assertTerms } from "../domain/Sale.js";

export class ApproveSale {
    constructor(dependencies) { Object.assign(this,dependencies); }

    async execute({actor,repo,client},id,body) {
        fields(body,["version","reviewedVersions","recoveryAgentId","referringEmployeeId"]);
        const {version,reviewedVersions={}}=body;
        check(Number.isInteger(version) && version>0 && reviewedVersions && typeof reviewedVersions==="object"
            && !Array.isArray(reviewedVersions),400,"Invalid approval review");
        const drafts = this.drafts(actor,client);
        const draft = await drafts.find(id,true);
        if (!draft) {
            check(!await drafts.consumed(id),409,"Draft already approved");
            check(false,404,"Draft unavailable");
        }
        check(draft.version===version,409,"Draft version changed");
        const approval = await this.approvalPolicy.current(actor.tenantId,client);
        const participants = await drafts.participants(id);
        check(participants[0]?.position===0,409,"Buyer required");
        check(participants.length-1>=approval.minimumGuarantors,409,"More guarantors required");
        await this.capacity(actor,participants,id,client);
        const terms = await drafts.commercial(id);
        check(terms.items.length && terms.items.every(i=>i.inventoryUnitId && i.sellingPrice),
            409,"Complete commercial selection required");
        await repo.lockUnits(id,terms.items.length);
        const policies = await this.policies.required(actor.tenantId,terms.mode,client);
        const input = {mode:terms.mode,items:terms.items.map(({inventoryUnitId,productId})=>({inventoryUnitId,productId})),
            months:terms.months ?? undefined,downPayment:terms.requestedDownPayment ?? undefined};
        const quote = await this.quotation.prepareDraftEdit(actor,input,client,id);
        assertTerms(terms,quote);
        const agent=terms.mode==="installment" ? uuid(body.recoveryAgentId) : null;
        check(agent || body.recoveryAgentId===undefined,400,"Cash sale cannot have a recovery agent");
        const referrer=body.referringEmployeeId===undefined ? null : uuid(body.referringEmployeeId);
        if (agent) await repo.validateAgent(agent);
        if (referrer) await repo.validateReferrer(referrer);
        const snapshot = {approval,...policies,participation:await this.limits.getEffectiveLimits(actor.tenantId,client),
            minimumDownPayment:quote.minimumDownPayment ?? null,timezone:"Asia/Karachi"};
        const [buyer,...guarantees] = await this.resolve(actor,client,draft,participants,reviewedVersions);
        const saleId = randomUUID();
        const {customerId} = await this.customers.forSaleApproval(actor,buyer,saleId,client);
        // Migration 045 requires guarantee membership before the approved header exists.
        await this.guarantors.forSaleApproval(actor,guarantees,saleId,customerId,client);
        await repo.insert(saleId,draft,customerId,quote,snapshot,referrer);
        if (agent) await repo.assign(saleId,agent,1);
        return repo.lock(saleId);
    }

    async resolve(actor,client,draft,rows,reviewed) {
        const identity = await this.people.forDraft(actor,client,"view");
        const keys = this.keys();
        const versions = {};
        const result = [];
        for (const row of rows) {
            const current = await identity.read(row.lookup,row.personId);
            let personId, version;
            if (current) {
                personId = current.id;
                version = reviewed[personId];
                check(Number.isInteger(version),409,"Review current participant versions");
            } else {
                const profile = keys.reveal([actor.tenantId,draft.id,draft.version,row.position,
                    row.lookup.toString("hex")],row);
                personId = await this.people.resolveForApproval(actor,profile,client);
                version = 1;
            }
            check(!versions[personId],409,"Duplicate participant");
            versions[personId] = version;
            result.push({personId,version});
        }
        await this.corrections.assertSaleApprovalEligible(actor,Object.keys(versions),client,versions);
        return result;
    }
}
