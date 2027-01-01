import { useState } from 'react';
import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { useDirectoryState, useRestoreScroll } from '../../../shared/hooks/useDirectoryState.js';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { homePath } from '../../../shared/utils/navigation.js';
import { hasPermission, sessionRevision } from '../../auth/utils/authSession.js';
import { canOpen } from '../../auth/utils/portalAccess.js';
import usePersons from '../../person/utils/usePersons.js';
import DiscardDialog from '../components/DiscardDialog.jsx';
import { listDrafts, pageSize } from '../services/saleDraftService.js';

function Directory() {
    const [query, change] = useDirectoryState('saleDrafts', { page: 1 });
    const [selected, select] = useState(null);
    const [notice, notify] = useState(null);
    const { loading, data, error } = usePersons(listDrafts, query);
    const view = canOpen('sale-drafts/:id');
    const discard = hasPermission('sale_draft:discard');
    useRestoreScroll(!loading);

    function refresh(message, failed) {
        select(null);
        notify({ message, failed });
        change({ ...query });
    }

    return <div className="space-y-4 text-sm">
        <div className="flex items-center justify-between">
            <h1 className="text-xl font-semibold">Sale drafts</h1>
            {canOpen('sale-drafts/new') && <RecordLink className="rounded-md bg-blue-600 px-4 py-2 text-white"
                to={homePath() + '/sale-drafts/new'}>New draft</RecordLink>}
            <button className="text-blue-700" disabled={loading} onClick={() => refresh('')}>Refresh</button>
        </div>
        {notice?.message && <p role={notice.failed ? 'alert' : 'status'}>{notice.message}</p>}
        {loading ? <p role="status">Loading drafts…</p> : error ? <p role="alert">{error}</p>
            : !data.length ? <p>No sale drafts on this page.</p>
                : <div className="overflow-x-auto rounded-md border border-gray-200 bg-white">
                    <table className="w-full text-left">
                        <thead className="bg-gray-50"><tr>
                            <th className="p-3">Draft</th><th>Version</th><th>Updated</th>{view && <th>Pricing</th>}{discard && <th>Action</th>}
                        </tr></thead>
                        <tbody>{data.map(row => <tr key={row.id} className="border-t border-gray-200">
                            <td className="p-3"><RecordLink className="text-blue-700"
                                to={view ? homePath() + '/sale-drafts/' + row.id : null}>{row.number}</RecordLink></td>
                            <td>{row.version}</td>
                            <td>{new Date(row.updatedAt).toLocaleString()}</td>
                            {view && <td><RecordLink className="text-blue-700" to={homePath() + "/sale-drafts/" + row.id + "/commercial"}>Commercial terms</RecordLink></td>}
                            {discard && <td className="p-3">
                                <button className="text-red-700" onClick={() => select(row)}>Discard</button>
                            </td>}
                        </tr>)}</tbody>
                    </table>
                </div>}
        <div className="flex items-center gap-4">
            <button disabled={loading || query.page === 1} className="text-blue-700 disabled:text-gray-400"
                onClick={() => change({ page: query.page - 1 })}>Previous</button>
            <span>Page {query.page}</span>
            <button disabled={data?.length !== pageSize} className="text-blue-700 disabled:text-gray-400"
                onClick={() => change({ page: query.page + 1 })}>Next</button>
        </div>
        {discard && selected && <DiscardDialog draft={selected} close={() => select(null)} refresh={refresh} />}
    </div>;
}

export default function SaleDraftsPage() {
    return <AppLayout title="Sale drafts">
        <Directory key={sessionRevision() + ':' + hasPermission('sale_draft:discard')} />
    </AppLayout>;
}
