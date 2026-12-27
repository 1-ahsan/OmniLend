import { cloneElement, useSyncExternalStore } from 'react';
import { permissionState, subscribeSession } from '../features/auth/utils/authSession.js';
import { canVisit } from '../features/auth/utils/portalAccess.js';
import { refreshPermissions } from '../services/api/apiClient.js';
import AppLayout from '../shared/layouts/AppLayout.jsx';

export default function PermissionRoute({ path, children }) {
    const { permissions, error } = useSyncExternalStore(subscribeSession, permissionState);
    if (canVisit(path)) {
        // Re-render action controls without replacing an authorized editor.
        return cloneElement(children);
    }
    const loading = permissions === null && !error;
    return (
        <AppLayout title="Access">
            <p role={loading ? 'status' : 'alert'} className="text-sm">
                {loading ? 'Verifying permissions…' : error || 'You do not have access to this page.'}
            </p>
            {!loading && <button className="mt-2 text-blue-700" onClick={() => refreshPermissions().catch(() => {})}>
                Refresh permissions
            </button>}
        </AppLayout>
    );
}
