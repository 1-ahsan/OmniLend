import { canOpen } from '../../auth/utils/portalAccess.js';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import useApprovalCounts from '../hooks/useApprovalCounts.js';

export default function ApprovalOverview() {
    const { items, total, refresh, incomplete, loading, failed } = useApprovalCounts();
    const corrections = canOpen('person-corrections');
    const countable = items.some(item => !item.reviewOnly);
    return (
        <section className="space-y-4 text-sm text-gray-700">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-semibold text-gray-900">Approval overview</h1>
                {countable && <button type="button" className="rounded-md border border-gray-300 bg-white px-3 py-2 disabled:opacity-50"
                    disabled={loading} onClick={refresh}>Refresh counts</button>}
            </div>
            <div role="status" className="space-y-1">
                {!items.length ? (corrections ? null : <p>No accessible approval queues.</p>) : !countable ? <p>Rejection access only.</p> : <>
                    <p className="font-semibold text-gray-900">
                        {incomplete ? 'Incomplete total' : 'Total actionable approvals'} · {total ?? (loading ? 'Loading…' : 'Unavailable')}
                    </p>
                    {loading && <p>Loading approval counts…</p>}
                    {failed && <p>Some counts are unavailable. Only loaded queues are included.</p>}
                    {!corrections && !incomplete && total === 0 && <p>No actionable approvals.</p>}
                </>}
            </div>
            <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
                {corrections && <li className="p-4">
                    <Link to="/manager/person-corrections" className="flex flex-wrap justify-between gap-2">
                        <span className="font-medium text-blue-700">Person Corrections</span>
                        <span>Excluded from approval counts</span>
                    </Link>
                </li>}
                {items.map(item => (
                    <li key={item.path} className="p-4">
                        <Link to={item.path} className="flex items-center gap-3">
                            <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                                <span className="font-medium text-blue-700">{item.name}</span>
                                <span>{item.reviewOnly ? 'Rejection access only' : item.loading ? 'Loading…' : item.error ? 'Unavailable' :
                                    item.pending === 0 ? 'No pending requests' :
                                        item.pending + ' actionable'}</span>
                            </span>
                            <ChevronRight size={16} aria-hidden="true" />
                        </Link>
                        {item.error && <p role="alert" className="mt-2 text-red-700 wrap-anywhere">
                            {item.error}
                            {item.retry && <button type="button" onClick={item.retry} className="ml-3 text-blue-700"
                                aria-label={'Retry ' + item.name}>Retry</button>}
                        </p>}
                    </li>
                ))}
            </ul>
        </section>
    );
}
