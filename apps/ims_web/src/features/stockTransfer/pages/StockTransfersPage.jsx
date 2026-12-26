import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { useDirectoryState, useRestoreScroll } from '../../../shared/hooks/useDirectoryState.js';
import { useApprovalPage } from '../../approvals/hooks/useApprovalCount.js';
import { canOpen } from '../../auth/utils/portalAccess.js';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { hasPermission, getSession } from '../../auth/utils/authSession.js';
import { Pages } from '../../purchase/components/PurchaseList.jsx';
import StockTable from '../../inventory/components/StockTable.jsx';
import { TransferQueue, useTransfers } from '../hooks/useTransfers.js';
import TransferState from '../components/TransferState.jsx';

const field = 'min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2';

export default function StockTransfersPage({ approvals = false }) {
    const title = approvals ? 'Stock Transfer Approvals' : 'Stock Transfers';
    return (
        <AppLayout title={title}>
            <section className="space-y-5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h1 className="text-xl font-semibold text-gray-800">{title}</h1>
                    {!approvals && canOpen('stock-transfers/new') && <RecordLink className="rounded-md bg-blue-600 px-4 py-2 text-white" to="new">New Transfer Request</RecordLink>}
                </div>
                <Directory key={approvals ? 'approvals' : 'directory'} approvals={approvals} />
            </section>
        </AppLayout>
    );
}

function Directory({ approvals }) {
    const [filters, setFilters] = useDirectoryState('filters', {});
    const [page, setPage] = useDirectoryState('page', 1);
    const result = useTransfers(approvals ? 'queue' : 'directory', { ...filters, page });
    useRestoreScroll(!result.loading);
    useApprovalPage(TransferQueue, approvals, Boolean(filters.q || filters.status || (filters.direction && filters.direction !== 'all')), result);
    const branches = useTransfers(hasPermission('stock_transfer:create') ? 'branches' : null);
    const current = getSession().user.branchId;
    const name = id => id === current ? 'My branch' : branches.data?.get(id) || id;
    const bind = key => ({
        value: filters[key] ?? '',
        onChange: event => { setFilters({ ...filters, [key]: event.target.value }); setPage(1); },
    });
    const statuses = ['pending_approval', 'approved', 'rejected', 'cancelled', 'in_transit', 'received', 'discrepancy', 'resolved'];
    const { rows, pagination } = result.data ?? {};
    return (
        <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <input aria-label="Search transfers" type="search" maxLength={150} placeholder="Reference, branch or product"
                    className={field + ' sm:col-span-2'} {...bind('q')} />
                {!approvals && <><select aria-label="Direction" className={field} {...bind('direction')}>
                    <option value="">All directions</option>
                    <option value="incoming">Incoming</option>
                    <option value="outgoing">Outgoing</option>
                </select>
                <select aria-label="Status" className={field} {...bind('status')}>
                    <option value="">All statuses</option>
                    {[...statuses].map(value => <option key={value}>{value}</option>)}
                </select>
                </>}
            </div>
            {branches.error && <TransferState result={branches} />}
            {!result.data ? <TransferState result={result} /> : <>
                {pagination.totalPages <= 1 && <p role="status">{pagination.total} records</p>}
                {!rows.length ? <p>No matching transfers.</p> : <StockTable rows={rows} columns={[
                    ['Reference', row => <RecordLink className="font-medium text-blue-700" to={row.id}>{row.transferNumber}</RecordLink>],
                    ['Direction', row => row.sourceBranchId === current ? 'Outgoing' : 'Incoming'],
                    ['Source', row => name(row.sourceBranchId)], ['Destination', row => name(row.destinationBranchId)],
                    ['Requested (UTC)', row => row.requestedAt.slice(0, 10)], ['Requested by', row => row.requestedBy],
                    ['Status', row => row.status.replaceAll('_', ' ')],
                ]} />}
                <Pages page={page} setPage={setPage} pagination={pagination} />
            </>}
        </>
    );
}
