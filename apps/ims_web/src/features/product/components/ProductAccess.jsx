import { useSyncExternalStore } from 'react';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { hasAllPermissions, permissionState, subscribeSession } from '../../auth/utils/authSession.js';
import { refreshPermissions } from '../../../services/api/apiClient.js';

export default function ProductAccess({ required, page: Page }) {
    const { permissions, error } = useSyncExternalStore(subscribeSession, permissionState);
    if (hasAllPermissions(required)) {
        return <Page key={permissions.filter(code => code.startsWith('product:')).join('|')} />;
    }

    return (
        <AppLayout title="Products">
            {permissions === null && !error ? <p role="status">Verifying permissions…</p> :
                <p role="alert" className="text-sm text-red-700">
                    {error || 'You do not have permission to access this product page.'}
                    <button className="ml-3 text-blue-700" onClick={() => refreshPermissions().catch(() => {})}>
                        Refresh permissions
                    </button>
                </p>}
        </AppLayout>
    );
}
