import { getSession } from '../../auth/utils/authSession.js';
import { useApprovalCount } from '../../approvals/hooks/useApprovalCount.js';
import installmentPlanService from '../services/installmentPlanService.js';

import { ApprovalQueue } from '../utils/approvalQueue.js';

async function loadPlanCount() {
    const { pagination } = await installmentPlanService.getPendingPlans({ limit: 1 });
    return { totalPending: pagination.total };
}

export function ApprovalQueueProvider({ children }) {
    const user = getSession()?.user;
    const count = useApprovalCount('installment-plan', loadPlanCount);
    if (user?.accountType !== 'tenant_manager') return children;
    const unavailable = !user.branchId ? 'A branch assignment is required to review plans.' : '';
    return (
        <ApprovalQueue.Provider value={{ ...count, user, unavailable }}>
            {children}
        </ApprovalQueue.Provider>
    );
}
