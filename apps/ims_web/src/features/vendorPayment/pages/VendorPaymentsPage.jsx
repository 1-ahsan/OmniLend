import { useState } from 'react';
import { Link } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { usePayments } from '../hooks/usePayments.js';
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
                    {!approvals && <Link className="rounded-md bg-blue-600 px-4 py-2 text-white" to="new">Record Payment</Link>}
                </div>
                <Directory approvals={approvals} />
            </section>
        </AppLayout>
    );
}

function Directory({ approvals }) {
    const [page, setPage] = useState(1);
    const [status, setStatus] = useState('');
    const [vendor, setVendor] = useState(null);
    const result = usePayments('directory', null, {
        page, ...(vendor && { vendorId: vendor.id }),
        ...(approvals ? { actionable: true } : status && { status }),
    });
    return (
        <>
            <div className="grid items-end gap-3 sm:grid-cols-2">
                <VendorPicker settlement value={vendor} change={value => { setVendor(value); setPage(1); }} />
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
                    <Link className="font-medium text-blue-700 wrap-anywhere" to={encodeURIComponent(row.id)}>
                        {row.referenceNumber || row.id} · {row.vendor.name}
                    </Link>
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
