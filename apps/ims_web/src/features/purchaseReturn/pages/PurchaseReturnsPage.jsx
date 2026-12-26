import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { useDirectoryState, useRestoreScroll } from '../../../shared/hooks/useDirectoryState.js';
import { useApprovalPage } from '../../approvals/hooks/useApprovalCount.js';
import { canOpen, pendingReviewFilter } from '../../auth/utils/portalAccess.js';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import VendorPicker from '../../vendor/components/VendorPicker.jsx';
import { Pages } from '../../purchase/components/PurchaseList.jsx';
import { ReturnQueue, useReturns } from '../hooks/useReturns.js';
import ReturnState from '../components/ReturnState.jsx';
import ReturnList from '../components/ReturnList.jsx';

export default function PurchaseReturnsPage({ approvals = false }) {
    const title = approvals ? 'Purchase Return Approvals' : 'Purchase Returns';
    return (
        <AppLayout title={title}>
            <section className="space-y-5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h1 className="text-xl font-semibold text-gray-800">{title}</h1>
                    {!approvals && canOpen('purchase-returns/new') && <RecordLink className="rounded-md bg-blue-600 px-4 py-2 text-white" to="new">Create Purchase Return</RecordLink>}
                </div>
                <Directory key={approvals ? 'approvals' : 'directory'} approvals={approvals} />
            </section>
        </AppLayout>
    );
}

function Directory({ approvals }) {
    const [page, setPage] = useDirectoryState('page', 1);
    const [selection, setVendor] = useDirectoryState('vendor', null);
    const [filters, setFilters] = useDirectoryState('filters', approvals ? {} : { status: '' });
    const vendor = canOpen('vendors') ? selection : null;
    const result = useReturns('directory', null, {
        page, ...(vendor && { vendorId: vendor.id }),
        ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
        ...(approvals && pendingReviewFilter('purchase_return')),
    });
    useRestoreScroll(!result.loading);
    useApprovalPage(ReturnQueue, approvals, Boolean(vendor || filters.from || filters.to), result);
    const bind = key => ({
        value: filters[key] ?? '',
        onChange: event => {
            setPage(1);
            setFilters({ ...filters, [key]: event.target.value });
        },
    });
    const field = 'min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2';
    return (
        <>
            <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {canOpen('vendors') && <VendorPicker settlement value={vendor} change={value => { setVendor(value && { id: value.id, name: value.name }); setPage(1); }} />}
                {!approvals && <select aria-label="Return status" className={field} {...bind('status')}>
                    <option value="">All statuses</option>
                    <option value="pending_approval">Pending approval</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                </select>}
                <label className={field}>From <input type="date" max={filters.to} {...bind('from')} /></label>
                <label className={field}>To <input type="date" min={filters.from} {...bind('to')} /></label>
            </div>
            {!result.data ? <ReturnState result={result} /> : <>
                <ReturnList rows={result.data.rows} />
                <Pages page={page} setPage={setPage} pagination={result.data.pagination} />
            </>}
        </>
    );
}
