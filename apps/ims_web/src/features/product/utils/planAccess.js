function hasPlanAccess(user, plan, managerBranchId) {
    if (!user?.id || !plan?.createdBranchId || !user.permissions?.includes('installment-plan:view')) return false;

    if (user.accountType === 'tenant_manager') {
        return managerBranchId === plan.createdBranchId;
    }

    // The list and detail endpoints restrict non-approved plans to the current branch.
    return user.accountType === 'tenant_user' && user.branchId === plan.createdBranchId
        && user.id === plan.createdByUserId
        && ['pending', 'rejected'].includes(plan.approvalStatus?.toLowerCase());
}

export function canEditPlan(user, plan, managerBranchId) {
    return hasPlanAccess(user, plan, managerBranchId)
        && user.permissions?.includes('installment-plan:update') === true;
}

export function canDeletePlan(user, plan, managerBranchId) {
    return hasPlanAccess(user, plan, managerBranchId)
        && user.permissions?.includes('installment-plan:delete') === true;
}

export function canReviewPlan(user, plan, managerBranchId, action) {
    return hasPlanAccess(user, plan, managerBranchId)
        && plan.approvalStatus?.toLowerCase() === 'pending'
        && hasReviewPermission(user, action);
}

export function hasReviewPermission(user, action) {
    return user?.accountType === 'tenant_manager' && Boolean(user.branchId)
        && user.permissions?.includes('installment-plan:view') === true
        && ['approve', 'reject'].includes(action)
        && user.permissions?.includes(`installment-plan:${action}`) === true;
}
