import ApprovalProviders from '../features/approvals/components/ApprovalProviders.jsx';
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { refreshPermissions } from '../services/api/apiClient.js';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import {
    getSession, permissionState, invalidateSession, isCurrent, sessionRevision, sessionSnapshot, subscribeSession,
} from '../features/auth/utils/authSession.js';

export default function ProtectedRoute({
    allowedAccountTypes = [],
    replacementOnly = false,
    guestOnly = false,
}) {
    const revision = useSyncExternalStore(subscribeSession, sessionRevision);
    const location = useLocation();
    const session = getSession();

    useLayoutEffect(() => {
        const snapshot = sessionSnapshot();
        let timer;

        function revalidate() {
            clearTimeout(timer);
            if (!isCurrent(snapshot)) return;
            const current = getSession();
            if (!current) {
                if (snapshot.token !== null || snapshot.identity !== null) invalidateSession(snapshot);
                return;
            }
            const remaining = current.expiresAt - Date.now();
            timer = setTimeout(revalidate, Math.min(remaining, 2147483647));
        }

        function refresh() {
            const current = getSession();
            if (current && !current.restricted && document.visibilityState !== 'hidden') {
                refreshPermissions().catch(() => {});
            }
        }

        function resume(event) {
            if (event.persisted || !isCurrent(snapshot)) {
                window.location.reload();
                return;
            }
            revalidate();
            if (event.type !== 'pageshow') refresh();
        }

        revalidate();
        const { permissions, error } = permissionState();
        if (permissions === null && !error) refresh();
        window.addEventListener('pageshow', resume);
        window.addEventListener('focus', resume);
        document.addEventListener('visibilitychange', resume);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('pageshow', resume);
            window.removeEventListener('focus', resume);
            document.removeEventListener('visibilitychange', resume);
        };
    }, [revision, location.key]);

    if (guestOnly) {
        return session ? <Navigate to={session.destination} replace /> : <Outlet />;
    }

    if (!session) return <Navigate to="/login" replace />;

    if (session.restricted) {
        return replacementOnly ? <Outlet /> : <Navigate to="/replace-password" replace />;
    }

    if (replacementOnly || !allowedAccountTypes.includes(session.user.accountType)) {
        return <Navigate to={session.destination} replace />;
    }

    const { id, tenantId, branchId } = session.user;
    const scope = JSON.stringify([revision, tenantId, id, branchId]);
    return <ApprovalProviders key={scope}><Outlet /></ApprovalProviders>;
}
