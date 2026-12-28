import { check,uuid } from "../../domain/Person.js";
import { PersonCorrection } from "../../domain/PersonCorrection.js";

const writes = new Set(["create","update","withdraw","approve","reject"]);

export class PersonCorrectionService {
    constructor(dependencies) { Object.assign(this,dependencies); }

    async execute(actor,action,input) {
        const writing = writes.has(action);
        const permission = ["list","get"].includes(action) ? "view" : action;
        check(Object.hasOwn(this.operations,action) && actor?.tenantId &&
            ((!writing && actor.role==="OWNER") ||
            (actor.branchId && actor.employeeId && (["MANAGER","DATA_OPERATOR"].includes(actor.role)) &&
            (!writing || (["approve","reject"].includes(action) ? actor.role==="MANAGER" : actor.role==="DATA_OPERATOR")))),
            403,"Correction access denied");
        return this.unitOfWork.execute(async client => {
            const repo = this.repository(actor,client);
            if (writing || action==="prepare_sensitive" || (action==="get" && actor.role!=="OWNER")) await repo.lockScope();
            const authorize = code => this.personService.authorize(actor,"person_correction:"+code,client,writing);
            await authorize(permission);
            await this.personService.authorize(actor,"person:view",client,writing);
            const ctx = {actor,client,repo,authorize,people:this.people};
            ctx.log = (event,r,old) => this.log(ctx,event,r,old);
            ctx.protect = async register => {
                const keys = this.keys();
                await this.people.checkKeys(keys.checks(),client,register);
                return keys;
            };
            if (action!=="list" && action!=="create" && action!=="status" && action!=="prepare_sensitive") {
                const id = uuid(input.id);
                const initial = await repo.find(id);
                check(initial,404,"Correction unavailable");
                // Discover the immutable Person ID first. Always lock Person before request.
                [ctx.person] = await this.people.lockPeople(actor.tenantId,[initial.personId],client,!writing);
                ctx.request = await repo.find(id,writing);
                check(ctx.request,404,"Correction unavailable");
                if (writing) PersonCorrection.pending(ctx.request,input.body?.version);
            }
            return this.operations[action].execute(ctx,input);
        }).catch(error => {
            check(error.constraint!=="person_correction_one_pending",409,"Correction already pending");
            throw error;
        });
    }

    async log({actor,client},event,r,old) {
        const state = row => ({status:row.status,version:row.version});
        await this.audit.log({tenantId:actor.tenantId,userId:actor.id,branchId:r.branchId,
            entityType:"person_correction",entityId:r.id,action:"person.correction_"+event,
            oldValues:old ? state(old) : null,newValues:state(r),
            metadata:{personId:r.personId,personVersion:r.personVersion}},client);
    }

    async withdrawBranchCorrections(actor,branchId,cause,client) {
        check(client && actor?.role==="OWNER" && ["deactivated","deleted"].includes(cause),403,"Branch access denied");
        await this.personService.authorize(actor,cause==="deleted" ? "branch:delete" : "branch:update",client);
        return this.branchWithdrawal.execute(actor,uuid(branchId),cause,client,this.repository(actor,client));
    }

    async assertSaleApprovalEligible(actor,ids,client,reviewedVersions) {
        await this.personService.guardApproval(actor,client);
        await this.personService.authorize(actor,"person_correction:status",client,true);
        return this.eligibility.execute(actor,ids,client,this.repository(actor,client),reviewedVersions);
    }
}
