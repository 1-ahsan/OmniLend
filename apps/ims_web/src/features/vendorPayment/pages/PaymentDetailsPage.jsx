import { useContext, useRef, useState } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import DecisionDialog from '../../../shared/components/DecisionDialog.jsx';
import PaymentInfo from '../components/PaymentInfo.jsx';
import PaymentState from '../components/PaymentState.jsx';
import { PaymentQueue, usePayments } from '../hooks/usePayments.js';
import { Pages } from '../../purchase/components/PurchaseList.jsx';
import { getSession } from '../../auth/utils/authSession.js';
import { minorUnits } from '../../purchase/utils/amounts.js';
import PlanDialog from '../../product/components/PlanDialog.jsx';
import { decidePayment } from '../services/paymentService.js';
import { displayAmount } from '../utils/allocations.js';

export default function PaymentDetailsPage({ approvals = false }) {
    const { id } = useParams();
    return (
        <AppLayout title={approvals ? 'Review Vendor Payment' : 'Vendor Payment Details'}>
            <Details key={id} id={id} approvals={approvals} />
        </AppLayout>
    );
}

function Details({ id, approvals }) {
    const queue = useContext(PaymentQueue);
    const result = usePayments(approvals ? 'review' : 'detail', id);
    const payment = result.data?.payment;
    const [action, setAction] = useState('');
    const { state } = useLocation();
    const [notice, setNotice] = useState(state?.notice ? { message: state.notice } : null);
    const [saving, setSaving] = useState(false);
    const submitting = useRef(false);
    const manager = getSession()?.user.accountType === 'tenant_manager';
    const pending = payment?.status === 'pending_approval';
    const rejected = payment?.status === 'rejected';
    const approved = payment?.status === 'approved';
    const actions = manager && pending ? (queue.status === 403 ? ['reject'] : ['reject', 'approve']) : [];
    const base = manager ? '/manager' : '/data-operator';
    const path = base + '/vendor-payments/' + id;

    async function resubmit() {
        if (submitting.current) return;
        submitting.current = true;
        setSaving(true);
        try {
            complete(null, await decidePayment(id, 'submit', null, payment.version));
        } catch (error) {
            complete(error.message);
        } finally {
            submitting.current = false;
            setSaving(false);
        }
    }

    function complete(conflict, response) {
        setAction('');
        setNotice({ conflict, message: conflict || response?.message });
        queue.retry();
        result.retry();
    }

    return (
        <section className="space-y-4 text-sm wrap-anywhere">
            <Link to=".." relative="path" className="text-blue-700">Back to {approvals ? 'Vendor Payment Approvals' : 'Vendor Payments'}</Link>
            {notice?.message && <p role={notice.conflict ? 'alert' : 'status'}>{notice.message}</p>}
            {!payment ? <PaymentState result={result} /> : <>
                <h1 className="text-xl font-semibold">Payment {payment.referenceNumber || id}</h1>
                <PaymentInfo payment={payment} />
                <div className="flex flex-wrap items-center justify-end gap-3">
                    <Link className="text-blue-700" to={base + '/vendors/' + payment.vendorId}>View vendor</Link>
                    {(pending || rejected || (manager && approved)) &&
                        <Link className="text-blue-700" to={path + '/edit'}>{approved ? 'Correct payment' : 'Edit payment'}</Link>}
                    {manager && approved && minorUnits(payment.availableAdvance) > 0n &&
                        <Link className="text-blue-700" to={path + '/allocate'}>Allocate advance</Link>}
                    {!manager && rejected && <button type="button" onClick={() => setAction('submit')}>Resubmit</button>}
                    {actions.map(value => (
                        <button type="button" key={value} onClick={() => setAction(value)}
                            className={`rounded-md px-4 py-2 text-white ${value === 'approve' ? 'bg-green-700' : 'bg-red-700'}`}>
                            {value === 'approve' ? 'Approve' : 'Reject'}
                        </button>
                    ))}
                </div>
                {manager && approved && <>
                    <History kind="corrections" id={id} />
                    <History kind="allocations" id={id} />
                </>}
                {action === 'submit' && <PlanDialog title="Resubmit payment?" onCancel={() => !saving && setAction('')}>
                    <p>{payment.vendor.name} · {displayAmount(payment.amount)}</p>
                    <div className="mt-4 flex justify-end gap-4">
                        <button disabled={saving} onClick={() => setAction('')}>Cancel</button>
                        <button disabled={saving} onClick={resubmit}>Confirm</button>
                    </div>
                </PlanDialog>}
                {actions.includes(action) && <DecisionDialog subject="Vendor Payment" action={action}
                    description={`${payment.referenceNumber || id} · ${payment.vendor.name} · ${displayAmount(payment.amount)}`}
                    onCancel={() => setAction('')} onComplete={complete}
                    decide={reason => decidePayment(id, action, reason, payment.version)} />}
            </>}
        </section>
    );
}

function History({ kind, id }) {
    const [page, setPage] = useState(1);
    const result = usePayments(kind, id, { page });
    const corrections = kind === 'corrections';
    return (
        <section className="space-y-3">
            <h2 className="font-semibold">{corrections ? 'Correction history' : 'Allocation history'}</h2>
            {!result.data && <PaymentState result={result} />}
            {result.data?.rows.length === 0 && <p>No {kind} recorded.</p>}
            {result.data?.rows.map(row => (
                <details key={row.id} className="rounded-lg border border-gray-200 bg-white p-4">
                    <summary>{row.createdAt} · {corrections ? row.reason : row.reversalOf ? 'Reversal' : 'Allocation'}</summary>
                    {corrections ? <>
                        <p>Corrected by {row.correctedBy}</p>
                        {[row.previousValues, row.newValues].map(item => (
                            <div key={item.version}>
                                <p>Version {item.version} · {item.paymentDate} · {item.paymentMethod} · {displayAmount(item.amount)}</p>
                                <p>{item.reference} {item.notes}</p>
                                {item.allocations.map(entry => <p key={entry.purchaseId}>{entry.purchaseId} · {displayAmount(entry.amount)}</p>)}
                            </div>
                        ))}
                    </> : <p>Purchase {row.purchaseId} · {displayAmount(row.amount)} · Version {row.paymentVersion}</p>}
                </details>
            ))}
            {result.data && <Pages page={page} setPage={setPage} pagination={result.data.pagination} />}
        </section>
    );
}
