import { Link } from 'react-router-dom';
import { homePath } from '../../../shared/utils/navigation.js';
import { canVisit } from '../../auth/utils/portalAccess.js';

export default function SaleDraftShortcuts({ list = true, create = true }) {
    const directory = homePath() + '/sale-drafts';
    return <>
        {list && canVisit(directory) && <Link to={directory}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-gray-700 hover:bg-gray-50">
            Sale Drafts
        </Link>}
        {create && canVisit(directory + '/new') && <Link to={directory + '/new'}
            className="rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700">
            New Sale Draft
        </Link>}
    </>;
}
