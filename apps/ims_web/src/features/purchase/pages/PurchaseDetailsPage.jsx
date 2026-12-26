import { useDirectoryState, useRestoreScroll } from '../../../shared/hooks/useDirectoryState.js';
import { directoryPath } from '../../../shared/utils/navigation.js';
import { BackLink, RecordLink } from '../../../shared/components/RecordLink.jsx';
import { canEditRecord, canOpen, canResubmit } from '../../auth/utils/portalAccess.js';
import ReturnHistory from '../../purchaseReturn/components/ReturnHistory.jsx';
import { useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { getSession } from '../../auth/utils/authSession.js';
import PlanDialog from '../../product/components/PlanDialog.jsx';
import PurchaseInfo from '../components/PurchaseInfo.jsx';
import { Pages } from '../components/PurchaseList.jsx';
import usePurchaseData from '../hooks/usePurchaseData.js';
import { getCorrections, getPurchase, savePurchase } from '../services/purchaseService.js';
import { displayAmount } from '../../vendorPayment/utils/allocations.js';

function Corrections({ id }) {
    const [page, setPage] = useDirectoryState('correctionsPage', 1);
    const { data, loading, error, retry } = usePurchaseData(getCorrections, JSON.stringify([id, page]));
    return (
        <section className="space-y-3">
            <h2 className="font-semibold">Correction history</h2>
            {loading && <p role="status">Loading history…</p>}
            {error && <p role="alert">{error} <button onClick={retry}>Retry</button></p>}
            {data && <>
                {!data.data.length && <p>No corrections recorded.</p>}
                {data.data.map(row => (
                    <details className="rounded-md border border-gray-200 bg-white p-4 wrap-anywhere" key={row.id}>
                        <summary>{row.createdAt} · {row.reason}</summary>
                        <p>Corrected by {row.correctedBy}</p>
                        {[row.previousValues, row.newValues].map(record => (
                            <p key={record.version}>Version {record.version} · {record.purchaseDate} · {displayAmount(record.totalAmount)} · {record.notes || 'No notes'}</p>
                        ))}
                    </details>
                ))}
                <Pages page={page} setPage={setPage} pagination={data.pagination} />
            </>}
        </section>
    );
}

export default function PurchaseDetailsPage() {
    const { id } = useParams();
    return <AppLayout title="Purchase Details"><Details key={id} id={id} /></AppLayout>;
}

function Details({ id }) {
    const { data, error, loading, retry } = usePurchaseData(getPurchase, id);
    useRestoreScroll(!loading);
    const { state } = useLocation();
    const manager = getSession().user.accountType === 'tenant_manager';
    const [confirm, setConfirm] = useState(false);
    const [notice, setNotice] = useState(state?.notice);
    const [failure, setFailure] = useState('');
    const [saving, setSaving] = useState(false);
    const sending = useRef(false);
    async function resubmit() {
        if (sending.current) return;
        sending.current = true;
        setSaving(true);
        setFailure('');
        setNotice('');
        try {
            await savePurchase(id, 'submit', { version: data.version });
            setNotice('Purchase resubmitted.');
        } catch (err) {
            setFailure(err.message);
        } finally {
            sending.current = false;
            setSaving(false);
            setConfirm(false);
            retry();
        }
    }
    return (
        <div className="space-y-5 text-sm">
            <BackLink fallback={directoryPath('purchases')} />
            {notice && <p role="status">{notice}</p>}
            {failure && <p role="alert">{failure}</p>}
            {loading && <p role="status">Loading purchase…</p>}
            {error && <p role="alert">{error} <button onClick={retry}>Retry</button></p>}
            {data && <>
                <h1 className="text-xl font-semibold">Purchase {data.reference}</h1>
                <PurchaseInfo purchase={data} retry={retry} />
                <div className="flex flex-wrap gap-4 text-blue-700">
                    {['pending_approval', 'rejected'].includes(data.status) && canEditRecord('purchase', false) && <RecordLink to="edit">Edit purchase</RecordLink>}
                    {manager && canEditRecord('purchase', true) && data.status === 'received' && <RecordLink to="edit">Correct purchase</RecordLink>}
                    {manager && canOpen('purchase-approvals/:id') && data.status === 'pending_approval' &&
                        <RecordLink to={'/manager/purchase-approvals/' + id}>Review purchase</RecordLink>}
                    {data.status === 'rejected' && canResubmit('purchase') &&
                        <button type="button" onClick={() => setConfirm(true)}>Resubmit</button>}
                </div>
                {data.status === 'received' && canOpen('purchase-returns') && <ReturnHistory kind="purchase" id={id} />}
                {data.status === 'received' && <Corrections id={id} />}
                {confirm && data.status === 'rejected' && canResubmit('purchase') && <PlanDialog title="Resubmit for approval?" onCancel={() => !saving && setConfirm(false)}>
                    <div className="flex justify-end gap-4">
                        <button disabled={saving} onClick={() => setConfirm(false)}>Cancel</button>
                        <button disabled={saving} onClick={resubmit}>{saving ? 'Submitting…' : 'Confirm'}</button>
                    </div>
                </PlanDialog>}
            </>}
        </div>
    );
}
