import { useContext, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import DecisionDialog from '../../../shared/components/DecisionDialog.jsx';
import ReturnInfo from '../components/ReturnInfo.jsx';
import ReturnState from '../components/ReturnState.jsx';
import { ReturnQueue, useReturns } from '../hooks/useReturns.js';
import { getSession } from '../../auth/utils/authSession.js';
import { Pages } from '../../purchase/components/PurchaseList.jsx';
import PlanDialog from '../../product/components/PlanDialog.jsx';
import FinancialFields from '../../vendorPayment/components/FinancialFields.jsx';
import { decideReturn } from '../services/returnService.js';
import { displayAmount } from '../../vendorPayment/utils/allocations.js';

export default function ReturnDetailsPage({ approvals = false }) {
    const { id } = useParams();
    return (
        <AppLayout title={approvals ? 'Review Purchase Return' : 'Purchase Return Details'}>
            <Details key={id} id={id} approvals={approvals} />
        </AppLayout>
    );
}

function Details({ id, approvals }) {
    const queue = useContext(ReturnQueue);
    const result = useReturns(approvals ? 'review' : 'detail', id);
    const record = result.data?.record;
    const [action, setAction] = useState('');
    const { state } = useLocation();
    const [notice, setNotice] = useState(state?.notice ? { message: state.notice } : null);
    const [saving, setSaving] = useState(false);
    const submitting = useRef(false);
    const manager = getSession().user.accountType === 'tenant_manager';
    const base = manager ? '/manager' : '/data-operator';
    const actions = manager && record?.status === 'pending_approval' ? (queue.status === 403 ? ['reject'] : ['reject', 'approve']) : [];

    async function resubmit() {
        if (submitting.current) return;
        submitting.current = true;
        setSaving(true);
        try {
            complete(null, await decideReturn(id, 'submit', null, record.version));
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
            <Link to=".." relative="path" className="text-blue-700">Back to {approvals ? 'Purchase Return Approvals' : 'Purchase Returns'}</Link>
            {notice?.message && <p role={notice.conflict ? 'alert' : 'status'}>{notice.message}</p>}
            {!record ? <ReturnState result={result} /> : <>
                <h1 className="text-xl font-semibold">Return {record.referenceNumber || id}</h1>
                <ReturnInfo record={record} />
                {!!actions.length && <p>Approval returns these units to the vendor and credits the purchase. Excess paid amounts become available advances.</p>}
                <div className="flex flex-wrap items-center justify-end gap-3">
                    <Link className="text-blue-700" to={base + '/vendors/' + record.vendorId}>View vendor</Link>
                    <Link className="text-blue-700" to={base + '/purchases/' + record.purchaseId}>View purchase</Link>
                    {!manager && record.status === 'rejected' && <>
                        <Link className="text-blue-700" to="edit">Edit return</Link>
                        <button type="button" onClick={() => setAction('submit')}>Resubmit</button>
                    </>}
                    {actions.map(value => (
                        <button type="button" key={value} onClick={() => setAction(value)}
                            className={`rounded-md px-4 py-2 text-white ${value === 'approve' ? 'bg-green-700' : 'bg-red-700'}`}>
                            {value === 'approve' ? 'Approve' : 'Reject'}
                        </button>
                    ))}
                </div>
                {manager && record.status === 'approved' && <Reconciliation id={id} />}
                <Events key={record.version} id={id} />
                {action === 'submit' && <PlanDialog title="Resubmit return?" onCancel={() => !saving && setAction('')}>
                    <p>{record.referenceNumber} · {record.vendor.name} · {displayAmount(record.totalAmount)}</p>
                    <div className="mt-4 flex justify-end gap-4">
                        <button disabled={saving} onClick={() => setAction('')}>Cancel</button>
                        <button disabled={saving} onClick={resubmit}>Confirm</button>
                    </div>
                </PlanDialog>}
                {actions.includes(action) && <DecisionDialog subject="Purchase Return" action={action}
                    description={`${record.referenceNumber || id} · ${record.vendor.name} · ${displayAmount(record.totalAmount)}`}
                    onCancel={() => setAction('')} onComplete={complete}
                    decide={reason => decideReturn(id, action, reason, record.version)} />}
            </>}
        </section>
    );
}

function Reconciliation({ id }) {
    const result = useReturns('reconciliation', id);
    const row = result.data;
    if (!row) return <ReturnState result={result} />;
    return (
        <section className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
            <h2 className="font-semibold">Reconciliation at approval</h2>
            <FinancialFields values={{
                'Previous obligation': displayAmount(row.previousObligation),
                'New obligation': displayAmount(row.newObligation),
                'Previously allocated': displayAmount(row.previousAllocated),
                'New allocation': displayAmount(row.newAllocated),
                'Advance released': displayAmount(row.releasedAdvance),
                Outstanding: displayAmount(row.outstanding),
            }} />
            {row.changes.map(item => (
                <p key={item.allocationId}>
                    <Link className="text-blue-700" to={'/manager/vendor-payments/' + item.paymentId}>Payment {item.paymentId}</Link>
                    {' · '}{displayAmount(item.previousAmount)} → {displayAmount(item.newAmount)}
                </p>
            ))}
        </section>
    );
}

function Events({ id }) {
    const [page, setPage] = useState(1);
    const result = useReturns('history', id, { page });
    if (!result.data) return <ReturnState result={result} />;
    return (
        <section className="space-y-3">
            <h2 className="font-semibold">Return history</h2>
            {!result.data.rows.length && <p>No events recorded.</p>}
            {result.data.rows.map(row => (
                <details key={row.id} className="rounded-md border border-gray-200 bg-white p-4">
                    <summary>{row.createdAt} · {row.event.replaceAll('_', ' ')} · Version {row.version}</summary>
                    <p>Recorded by {row.createdBy}</p>
                    <p>{row.newValues.rejectionReason ?? row.newValues.reason}</p>
                    <p>{row.newValues.totalQuantity} units · {displayAmount(row.newValues.totalAmount)}</p>
                    <p>{row.newValues.units.map(unit => unit.serialNumber).join(', ')}</p>
                </details>
            ))}
            <Pages page={page} setPage={setPage} pagination={result.data.pagination} />
        </section>
    );
}
