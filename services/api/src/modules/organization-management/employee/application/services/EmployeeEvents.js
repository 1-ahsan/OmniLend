export default class EmployeeEvents {
    constructor(repository, audit, notifications) {
        Object.assign(this,{repository,audit,notifications});
    }

    async record(actor, action, old, row, client, transfer = null) {
        const event = { tenantId:actor.tenantId,entityType:"employee",entityId:row.id };
        const type = "employee."+action;
        const metadata = { important: action !== "updated" };
        const snapshot = e => e && ({ branchId:e.branch_id,designationId:e.designation_id,role:e.role,
            employmentStatus:e.employment_status,salary:e.salary,bonus:e.bonus,
            ...(action==="updated" && {cnicChanged:old.cnic!==row.cnic,name:e.name,phone:e.phone,email:e.email,joiningDate:e.joining_date}) });
        await this.audit.log({ ...event,userId:actor.id,action:type,branchId:row.branch_id,
            oldValues:snapshot(old),newValues:{...snapshot(row),...(transfer && {transferId:transfer.id,
                destination:transfer.destination_branch_id,status:transfer.status,failure:transfer.failure_reason})},
            metadata },client);
        const branches = transfer ? [transfer.source_branch_id,transfer.destination_branch_id]
            : row.role==="manager" || old?.role==="manager" ? [] : [row.branch_id];
        const recipientUserIds = await this.repository.recipients(actor.tenantId,branches,client);
        if (recipientUserIds.length) await this.notifications.notifyMany({ ...event,actorUserId:action==='transfer_failed' ? null : actor.id,
            recipientUserIds,type,title:"Employee update",message:"Employee "+action.replaceAll("_"," ")+".",metadata },client);
    }
}
