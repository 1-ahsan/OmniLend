import { check } from "../../domain/entities/Designation.js";
import SalaryPolicy from "../../domain/entities/SalaryPolicy.js";
import { id } from "../validators/DesignationValidator.js";

export default class CompensationService {
    constructor(dependencies) {
        Object.assign(this, dependencies);
    }

    recordSalesBonus(context, {saleId, employeeId, amount}) {
        return this.#post(context, "SALES", false, saleId, employeeId, amount);
    }

    reverseSalesBonus(context, {saleId}) {
        return this.#post(context, "SALES", true, saleId);
    }

    recordRecoveryBonus(context, {paymentId, employeeId, assignmentRevision, amount}) {
        return this.#post(context, "RECOVERY", false, paymentId, employeeId, amount, assignmentRevision);
    }

    reverseRecoveryBonus(context, {paymentId}) {
        return this.#post(context, "RECOVERY", true, paymentId);
    }

    // Caller owns authorization, tenant/branch locks, assignment resolution and transaction.
    async #post(context, type, reverse, sourceId, employee, amount, revision) {
        const {client,actor} = context;
        check(client?.getTransactionStatus?.() === "T" && actor?.branchId && actor.tenantId && actor.id, 500, "Missing transaction scope");
        const recovery = type === "RECOVERY";
        const source = await this.repository.source(context,recovery,reverse,id(sourceId));
        const expected = recovery ? (reverse ? "reversed" : "confirmed") : (reverse ? "cancelled" : "approved");
        if (!source.fresh) return {skipped:"historical"};
        check(source.status === expected && source.instant,409,"Unexpected bonus source state");
        const day = await this.service.getTenantBusinessDate(actor.tenantId,source.instant,client);
        let entry;
        if (reverse) {
            entry = await this.repository.reverse(context,source,day);
        } else {
            if (employee == null) return {skipped:"unassigned"};
            if (recovery) check((typeof revision === "string" && revision.trim() && revision.length <= 128)
                || (Number.isSafeInteger(revision) && revision >= 0),409,"Assignment revision required");
            if (!await this.repository.eligible(context,id(employee),recovery)) return {skipped:"ineligible"};
            check(typeof amount === "string" && SalaryPolicy.cents(amount,true) === SalaryPolicy.cents(source.basis,true),
                409,"Bonus basis mismatch");
            const policy = await this.repository.automatic(context,type,day);
            if (!policy) return {skipped:"unconfigured"};
            const earned = this.service.calculateBonusAmount(policy,source.basis);
            if (earned === "0.00") return {skipped:"rounded-zero"};
            entry = await this.repository.earn(context,source,employee,revision,type,policy,earned,day);
        }
        if (!entry) return {skipped:"unchanged"};
        await this.record(context,"bonus-entry",reverse ? "reversed" : "earned",entry);
        return {entryId:entry.id};
    }

    async record({actor,client}, entityType, operation, row) {
        const event = {tenantId:actor.tenantId,entityType,entityId:row.id};
        const action = entityType + "." + operation;
        const metadata = {important:true};
        await this.audit.log({...event,branchId:actor.branchId,userId:actor.id,action,
            oldValues:null,newValues:row,metadata},client);
        const recipientUserIds = await this.designations.owners(actor.tenantId,client);
        if (recipientUserIds.length) await this.notifications.notifyMany({...event,recipientUserIds,
            actorUserId:actor.id,type:action,title:"Employee compensation",message:"Compensation " + operation,metadata},client);
    }
}
