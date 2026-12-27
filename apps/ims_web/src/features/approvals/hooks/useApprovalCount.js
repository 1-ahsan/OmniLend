import { useContext, useEffect, useLayoutEffect, useRef, useMemo, useSyncExternalStore } from 'react';
import { refreshPermissions } from '../../../services/api/apiClient.js';
import { canCount } from '../../auth/utils/portalAccess.js';
import { isCurrent, sessionSnapshot, sessionRevision } from '../../auth/utils/authSession.js';
import { createCounter } from '../utils/approvalCounts.js';

export function useApprovalFocus(enabled, refresh) {
    const latest = useRef(refresh);
    useLayoutEffect(() => { latest.current = refresh; }, [refresh]);
    useEffect(() => {
        if (!enabled) return;
        let sequence = 0;
        function focus() {
            if (document.visibilityState === 'hidden') return;
            const request = ++sequence;
            // Share ProtectedRoute's in-flight profile check before issuing queue reads.
            refreshPermissions().then(() => {
                if (sequence === request) latest.current();
            }).catch(() => {});
        }
        window.addEventListener('focus', focus);
        return () => {
            sequence++;
            window.removeEventListener('focus', focus);
        };
    }, [enabled]);
}

export function useApprovalCount(resource, load) {
    const revision = sessionRevision();
    const enabled = canCount(resource);
    const counter = useMemo(() => {
        const snapshot = sessionSnapshot();
        return createCounter(() => load(revision), () => enabled && isCurrent(snapshot) && canCount(resource));
    }, [enabled, revision, resource, load]);
    const state = useSyncExternalStore(counter.subscribe, counter.snapshot);
    return { ...state, retry: counter.retry, refresh: counter.retry, follow: enabled ? counter.follow : null };
}

export function useApprovalPage(context, active, filtered, result) {
    const queue = useContext(context);
    const follow = active && !filtered && queue?.follow;
    const { loading, error, retry, data } = result;
    const total = data?.pagination?.total;
    useLayoutEffect(() => {
        if (follow) return follow({ loading, error, total });
    }, [follow, loading, error, total]);

    useApprovalFocus(active && !loading, retry);
}
