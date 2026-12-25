import { useEffect, useState, useSyncExternalStore } from 'react';
import { getSession, sessionRevision, subscribeSession } from '../../auth/utils/authSession.js';
import installmentPlanService from '../services/installmentPlanService.js';

import { ApprovalQueue } from '../utils/approvalQueue.js';

export function ApprovalQueueProvider({ children }) {
    const revision = useSyncExternalStore(subscribeSession, sessionRevision);
    const user = getSession()?.user;
    if (user?.accountType !== 'tenant_manager') return children;

    return <ManagerQueue key={revision} user={user}>{children}</ManagerQueue>;
}

function ManagerQueue({ user, children }) {
    const [result, setResult] = useState({});
    const [request, setRequest] = useState(0);
    const unavailable = !user.branchId ? 'A branch assignment is required to review plans.' : '';

    function refresh() {
        setResult({});
        setRequest(value => value + 1);
    }

    useEffect(() => {
        if (unavailable) return;
        let active = true;
        async function load() {
            try {
                const { pagination } = await installmentPlanService.getPendingPlans({ limit: 1 });
                if (active) setResult({ data: { totalPending: pagination.total } });
            } catch (error) {
                if (active) setResult({ denied: error.status === 403, error: error.status === 403 ? 'Approval access denied. Open plans to check review access.' : error.message || 'Unable to load pending plans.' });
            }
        }
        // Skip effects cleaned up before the request starts, including Strict Mode remounts.
        queueMicrotask(() => { if (active) load(); });
        return () => { active = false; };
    }, [request, unavailable]);

    return (
        <ApprovalQueue.Provider value={{ ...result, user, refresh, unavailable }}>
            {children}
        </ApprovalQueue.Provider>
    );
}
