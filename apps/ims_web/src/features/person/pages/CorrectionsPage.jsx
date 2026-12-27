import { useCallback, useState } from 'react';
import { useLocation } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { BackLink, RecordLink } from '../../../shared/components/RecordLink.jsx';
import { useDirectoryState, useRestoreScroll } from '../../../shared/hooks/useDirectoryState.js';
import { directoryPath, homePath, validReference } from '../../../shared/utils/navigation.js';
import { sessionRevision } from '../../auth/utils/authSession.js';
import CorrectionDialog from '../components/CorrectionDialog.jsx';
import { getPerson } from '../services/personService.js';
import { correctionStatus, listCorrections } from '../services/correctionService.js';
import { allowed } from '../utils/correction.js';
import usePersons from '../utils/usePersons.js';

function Outcome({ id }) {
    const person = usePersons(getPerson, id);
    if (person.loading) return <p role="status">Refreshing person…</p>;
    if (person.error) return <p role="alert">{person.error}</p>;
    return <p>{person.data.name} · Profile version {person.data.version}</p>;
}

function LatestStatus({ id }) {
    const status = usePersons(correctionStatus, id);
    if (status.error) return <p role="alert">{status.error}</p>;
    if (status.loading) return <p role="status">Checking status…</p>;
    return <p>{status.data.hasPendingCorrection ? 'Correction pending. Review the latest version.' : 'No pending correction.'}</p>;
}

function Queue() {
    const [query, change] = useDirectoryState('corrections', { status: 'pending', page: 1 });
    const [dialog, setDialog] = useState(null);
    const [notice, setNotice] = useState(null);
    const { loading, error, data } = usePersons(listCorrections, query);
    useRestoreScroll(!loading);
    const finish = useCallback((message, failed, id) => {
        setDialog(null);
        if (message) {
            setNotice({ message, failed, id });
            change(previous => ({ ...previous }));
        }
    }, [change]);

    function open(row, mode) {
        setNotice(null);
        setDialog({ row, mode });
    }

    return <div className="space-y-4 text-sm">
        <BackLink fallback={directoryPath('persons')} />
        <h1 className="text-xl font-semibold">Branch person corrections</h1>
        <div className="flex gap-4">
            <select aria-label="Correction status" className="rounded-md border border-gray-300 bg-white p-2"
                value={query.status} onChange={event => change({ status: event.target.value, page: 1 })}>
                {['pending', 'approved', 'rejected', 'withdrawn'].map(value =>
                    <option key={value} value={value}>{value}</option>)}
            </select>
            <button className="text-blue-700" onClick={() => change({ ...query })}>Refresh</button>
        </div>
        {notice && <p role={notice.failed ? 'alert' : 'status'}>{notice.message}</p>}
        {notice?.id && <Outcome id={notice.id} />}
        {notice?.id && allowed('status') && <LatestStatus id={notice.id} />}
        {loading ? <p role="status">Loading corrections…</p> : error ? <p role="alert">{error}</p>
            : !data.length ? <p>No corrections on this page.</p>
                : <div className="overflow-x-auto rounded-md border border-gray-200 bg-white">
                    <table className="w-full text-left">
                        <thead className="bg-gray-50"><tr>
                            <th className="p-3">Person ID</th><th>Requested</th><th>Version</th><th>Actions or outcome</th>
                        </tr></thead>
                        <tbody>{data.map(row => <tr key={row.id} className="border-t border-gray-200">
                            <td className="p-3"><RecordLink className="text-blue-700"
                                to={validReference(row.personId) ? homePath() + '/persons/' + row.personId : null}>
                                {row.personId}
                            </RecordLink></td>
                            <td className="pr-3">{new Date(row.requestedAt).toLocaleString()}</td>
                            <td>{row.version}</td>
                            <td className="p-3">{row.status !== 'pending' ? row.reasonCode || row.status :
                                <div className="flex gap-3 text-blue-700">
                                    {allowed('detail') && <button onClick={() => open(row, 'review')}>Reveal proposal</button>}
                                    {allowed('withdraw') && <button onClick={() => open(row, 'withdraw')}>Withdraw</button>}
                                    {allowed('reject') && <button onClick={() => open(row, 'reject')}>Reject</button>}
                                </div>}</td>
                        </tr>)}</tbody>
                    </table>
                </div>}
        <div className="flex items-center gap-4">
            <button disabled={loading || query.page === 1} className="text-blue-700 disabled:text-gray-400"
                onClick={() => change({ ...query, page: query.page - 1 })}>Previous</button>
            <span>Page {query.page}</span>
            <button disabled={data?.length !== 20} className="text-blue-700 disabled:text-gray-400"
                onClick={() => change({ ...query, page: query.page + 1 })}>Next</button>
        </div>
        {dialog && <CorrectionDialog {...dialog} finish={finish} />}
    </div>;
}

export default function CorrectionsPage() {
    const location = useLocation();
    return <AppLayout title="Person corrections"><Queue key={sessionRevision() + ':' + location.key} /></AppLayout>;
}
