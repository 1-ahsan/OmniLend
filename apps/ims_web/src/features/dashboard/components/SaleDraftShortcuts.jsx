import { useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { homePath } from '../../../shared/utils/navigation.js';
import { permissionState, subscribeSession } from '../../auth/utils/authSession.js';
import { canVisit } from '../../auth/utils/portalAccess.js';

export default function SaleDraftShortcuts() {
    useSyncExternalStore(subscribeSession, permissionState);
    const directory = homePath() + '/sale-drafts';
    const create = directory + '/new';
    const canList = canVisit(directory);
    const canCreate = canVisit(create);
    if (!canList && !canCreate) return null;

    return (
        <nav aria-label="Sale draft shortcuts" className="mt-4 flex flex-wrap gap-3 text-sm">
            {canList && <Link to={directory}
                className="rounded-md border border-gray-300 bg-white px-4 py-2 text-gray-700 hover:bg-gray-50">
                Sale Drafts
            </Link>}
            {canCreate && <Link to={create}
                className="rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700">
                New Sale Draft
            </Link>}
        </nav>
    );
}
