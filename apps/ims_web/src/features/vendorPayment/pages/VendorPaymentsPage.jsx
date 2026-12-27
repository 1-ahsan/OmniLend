import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { useDirectoryState, useRestoreScroll } from '../../../shared/hooks/useDirectoryState.js';
import { useApprovalPage } from '../../approvals/hooks/useApprovalCount.js';
import { canOpen, pendingReviewFilter } from '../../auth/utils/portalAccess.js';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { PaymentQueue, usePayments } from '../hooks/usePayments.js';
import VendorPicker from '../../vendor/components/VendorPicker.jsx';
import { Pages } from '../../purchase/components/PurchaseList.jsx';
import PaymentState from '../components/PaymentState.jsx';
import FinancialFields from '../components/FinancialFields.jsx';
import { displayAmount } from '../utils/allocations.js';

export default function VendorPaymentsPage({ approvals = false }) {
    const title = approvals ? 'Vendor Payment Approvals' : 'Vendor Payments';
    return (
        <AppLayout title={title}>
            <section className="space-y-5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h1 className="text-xl font-semibold text-gray-800">{title}</h1>
                    {!approvals && canOpen('vendor-payments/new') && <RecordLink className="rounded-md bg-blue-600 px-4 py-2 text-white" to="new">Record Payment</RecordLink>}
                </div>
                <Directory key={approvals ? 'approvals' : 'directory'} approvals={approvals} />
            </section>
        </AppLayout>
    );
}

function Directory({ approvals }) {
    const [page, setPage] = useDirectoryState('page', 1);
    const [status, setStatus] = useDirectoryState('status', '');
    const [selection, setVendor] = useDirectoryState('vendor', null);
    const vendor = canOpen('vendors') ? selection : null;
    const result = usePayments('directory', null, {
        page, ...(vendor && { vendorId: vendor.id }),
        ...(approvals ? pendingReviewFilter('vendor_payment') : status && { status }),
    });
    useRestoreScroll(!result.loading);
    useApprovalPage(PaymentQueue, approvals, Boolean(vendor), result);
    return (
        <>
            <div className="grid items-end gap-3 sm:grid-cols-2">
                {canOpen('vendors') && <VendorPicker settlement value={vendor} change={value => { setVendor(value && { id: value.id, name: value.name }); setPage(1); }} />}
                {!approvals && <select className="rounded-md border border-gray-300 bg-white px-3 py-2"
                    aria-label="Payment status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
                    <option value="">All statuses</option>
                    <option value="pending_approval">Pending approval</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                </select>}
            </div>
            {!result.data && <PaymentState result={result} />}
            {result.data?.rows.length === 0 && <p>No matching payments.</p>}
            {result.data?.rows.map(row => (
                <article key={row.id} className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
                    <RecordLink className="font-medium text-blue-700 wrap-anywhere" to={encodeURIComponent(row.id)}>
                        {row.referenceNumber || row.id} · {row.vendor.name}
                    </RecordLink>
                    <FinancialFields values={{
                        Branch: row.branchId, Date: row.paymentDate.slice(0, 10), Method: row.paymentMethod,
                        Amount: displayAmount(row.amount), Approval: row.status.replaceAll('_', ' '),
                        'Recorded by': row.createdBy, 'External reference': row.reference || 'None',
                    }} />
                </article>
            ))}
            {result.data && <Pages page={page} setPage={setPage} pagination={result.data.pagination} />}
        </>
    );
}
