import EmployeeOperation, { login, requireState } from "./EmployeeOperation.js";

class TransferOperation extends EmployeeOperation {
    async destination(a,row,branch,designation,c,execute=false) {
        requireState(a.owner,"Owner required",403);
        requireState(row.employment_status==="active" && row.branch_id && row.designation_id,
            "Active assigned employee required");
        requireState(row.branch_id!==branch,"Already in destination branch");
        await this.policies.getApplicableManagerLimit(a.tenantId,row.branch_id,c);
        const role=await this.assignment(a,branch,designation,c,row.id);
        requireState(role===row.role || (!login(role) && !login(row.role)),"Change login role separately");
        if (execute || designation!==row.designation_id)
            await this.policies.validateSalary(a.tenantId,designation,row.salary,c);
        if (login(role)) await this.users.validateEmployeeAccount(row,c);
        return role;
    }

    async move(a,old,branch,designation,role,reason,c,transfer) {
        const row=await this.repo.update(a,old,{branch_id:branch,designation_id:designation,role},c);
        await this.employees.recordBranchAssignment(a,row,old.branch_id,reason,c,transfer?.effective_at);
        await this.repo.recordChanges(a,old,row,null,reason,c,transfer?.effective_at);
        if (login(role)) await this.users.recordBranchChange(a,old,row,c);
        const completed=transfer && await this.transfers.finish(transfer,null,c);
        await this.events.record(a,completed?"transfer_completed":"branch_assigned",old,row,c,completed);
        return completed ?? row;
    }
}

export class AssignManagerBranch extends TransferOperation {
    async run(a,row,data,c) {
        requireState(a.owner,"Owner required",403);
        requireState(!row.branch_id && row.role==="manager" && row.employment_status==="active" && data.branchId,
            "Active unassigned manager and branch required");
        await this.assignment(a,data.branchId,row.designation_id,c,row.id);
        return this.move(a,row,data.branchId,row.designation_id,row.role,"initial_assignment",c);
    }
}

export class ScheduleTransfer extends TransferOperation {
    async run(a,row,data,c) {
        const branch=data.destinationBranchId;
        const designation=data.destinationDesignationId ?? row.designation_id;
        requireState(branch,"Destination required",400);
        await this.destination(a,row,branch,designation,c);
        const today=await this.policies.getTenantBusinessDate(a.tenantId,null,c);
        const tomorrow=new Date(Date.parse(today)+86400000).toISOString().slice(0,10);
        const effective=await this.policies.localMidnight(a.tenantId,tomorrow,c);
        const result=await this.transfers.schedule(a,row,branch,designation,effective,data.reason,c);
        await this.events.record(a,"transfer_scheduled",row,row,c,result);
        return result;
    }
}

export class CancelTransfer extends EmployeeOperation {
    async run(a,row,data,c,id) {
        requireState(a.owner && id,"Owner and transfer required",403);
        const result=await this.cancel(a,row,c,id);
        requireState(result,"Pending transfer not found",404);
        return result;
    }
}

export class ProcessTransfers extends TransferOperation {
    async runOnce() {
        const results=[];
        for (const key of await this.transfers.due()) {
            try {
                const result=await this.uow.execute(c=>this.process(key,c));
                if (result) results.push(result);
            } catch (error) {
                // Keep the transfer pending until settlement. A failed transfer would re-enable cash posting.
                if (error.constraint === "unsettled_operator_cash") {
                    results.push({id:key.id,status:"pending",reason:"Outstanding Operator cash"});
                    continue;
                }
                console.error("Transfer will retry",key.id,error.code ?? error.name);
                results.push({id:key.id,status:"retry"});
            }
        }
        return results;
    }

    async process(key,c) {
        if (!await this.policies.lockEligibleTenant(key.tenant_id,c)) return;
        const t=await this.transfers.claim(key,c);
        if (!t) return;
        const requester={tenantId:t.tenant_id,id:t.requested_by};
        let a,row,role;
        // Only validation failures before the first write can become terminal failures.
        try {
            a=await this.repo.actor(requester,"transfer",c,true);
            row=await this.employees.getEmployee(a,t.employee_id,c,true);
            requireState(row.branch_id===t.source_branch_id && row.designation_id===t.source_designation_id,
                "Source assignment changed");
            role=await this.destination(a,row,t.destination_branch_id,t.destination_designation_id,c,true);
        } catch (error) {
            if (![400,403,404,409,422].includes(error.statusCode)) throw error;
            const failed=await this.transfers.finish(t,error.message,c);
            const source=row ?? {id:t.employee_id,branch_id:t.source_branch_id};
            await this.events.record(requester,"transfer_failed",source,source,c,failed);
            return failed;
        }
        return this.move(a,row,t.destination_branch_id,t.destination_designation_id,role,t.reason,c,t);
    }
}
