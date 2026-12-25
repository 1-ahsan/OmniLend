import { useRef, useState } from 'react';
import { getSession, sessionRevision } from '../../auth/utils/authSession.js';
import PlanDialog from '../../product/components/PlanDialog.jsx';
import { Pages } from '../../purchase/components/PurchaseList.jsx';
import { productLabel } from '../../purchase/utils/productLabel.js';
import { useTransfers } from '../hooks/useTransfers.js';
import { saveTransfer } from '../services/transferService.js';
import { allowed } from '../utils/lifecycle.js';
import { observations } from '../validation/transfer.js';
import TransferState from './TransferState.jsx';

const field = 'block w-full rounded-md border border-gray-300 p-2';
const button = 'rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50';

function Selection({ record, selected, change }) {
    const [page, setPage] = useState(1);
    const [q, setQuery] = useState('');
    const result = useTransfers('eligible', { id: record.id, page, q });
    return <>
        <label>Eligible units<input className={field} placeholder="Serial or IMEI" maxLength={150} value={q}
            onChange={e => { setQuery(e.target.value); setPage(1); }} /></label>
        {record.lines.map(line => {
            const picked = selected.filter(u => u.productId === line.productId);
            return <div key={line.id}>
                <p className="font-medium">{productLabel(line.product)} · {picked.length} / {line.quantity}</p>
                {picked.map(unit => <button key={unit.id} className="mr-3 text-red-700"
                    onClick={() => change(selected.filter(u => u.id !== unit.id))}>Remove {unit.serialNumber}</button>)}
            </div>;
        })}
        {!result.data ? <TransferState result={result} /> : <>
            {!result.data.rows.length && <p>No matching eligible units.</p>}
            {result.data.rows.map(unit => {
                const item = record.lines.find(line => line.productId === unit.productId);
                const full = selected.filter(u => u.productId === unit.productId).length >= item.quantity;
                return <button key={unit.id} className={field + ' text-left disabled:opacity-50'}
                    disabled={full || selected.some(u => u.id === unit.id)}
                    onClick={() => change([...selected, unit])}>
                    Select · {[productLabel(item.product), unit.serialNumber, ...unit.imeis].join(' · ')}
                </button>;
            })}
            <Pages page={page} setPage={setPage} pagination={result.data.pagination} />
        </>}
    </>;
}

export default function TransferOperation({ record, refresh }) {
    const [revision] = useState(sessionRevision);
    const [selected, change] = useState([]);
    const [reason, setReason] = useState('');
    const [scans, setScans] = useState('');
    const [review, setReview] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [stale, setStale] = useState(false);
    const retry = useRef(null);
    const saving = useRef(false);
    const can = action => allowed(record, getSession()?.user, action);
    const actions = ['approve', 'reject', 'cancel', 'dispatch', 'receive'].filter(can);
    if (!actions.length) return null;

    function prepare(action) {
        setError('');
        const fields = {};
        if (action === 'approve') {
            fields.items = record.items.map(item => ({
                transferItemId: item.id,
                unitIds: selected.filter(u => u.productId === item.productId).map(u => u.id),
            }));
            if (fields.items.some((item, i) => item.unitIds.length !== record.items[i].quantity)) {
                return setError('Select the exact requested quantity for every product.');
            }
        }
        if (action === 'cancel' || action === 'reject') {
            if (!reason.trim()) return setError('Enter a reason.');
            fields.reason = reason.trim();
        }
        if (action === 'receive') {
            try { fields.units = observations(scans); }
            catch (err) { return setError(err.message); }
            if (reason.trim()) fields.notes = reason.trim();
        }
        setReview({ action, fields });
    }

    async function submit() {
        if (saving.current) return;
        saving.current = true;
        setBusy(true);
        try {
            const next = await saveTransfer(record, review.action, review.fields, retry, revision);
            refresh(next.status);
        } catch (err) {
            setError(err.message);
            setStale(err.status === 409);
            setReview(null);
            setBusy(false);
            saving.current = false;
        }
    }

    return <section className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
        {can('approve') && <Selection record={record} selected={selected} change={change} />}
        {can('receive') && <label>Enter observed units, one per line. Separate serial, IMEIs and optional damaged marker with commas.
            Leave blank only if no units arrived.
            <textarea className={field} rows={5} value={scans} onChange={e => setScans(e.target.value)} />
        </label>}
        <label>{can('receive') ? 'Inspection notes (optional)' : 'Reason for rejection or cancellation'}
            <textarea className={field} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {stale ? <button className={button} onClick={() => refresh()}>Reload transfer and stock</button> :
            <div className="flex flex-wrap gap-3">{actions.map(action =>
                <button key={action} className={button + ' capitalize'} onClick={() => prepare(action)}>{action}</button>
            )}</div>}
        {review && <PlanDialog title={'Confirm ' + review.action} onCancel={() => !busy && setReview(null)}>
            <p>{record.transferNumber} · {record.source.name} → {record.destination.name}</p>
            {review.action === 'receive' && <p>{review.fields.units.length} observed, {record.units.length} expected.
                Any discrepancy keeps the entire shipment in transit.</p>}
            {review.action === 'dispatch' && <p>Dispatch all {record.units.length} reserved units?</p>}
            {review.action === 'approve' && <p>Reserve {selected.length} selected units?</p>}
            <p className="wrap-anywhere">{review.fields.reason || review.fields.notes}</p>
            <div className="mt-4 flex justify-end gap-3">
                <button disabled={busy} onClick={() => setReview(null)}>Back</button>
                <button className={button} disabled={busy} onClick={submit}>Confirm {review.action}</button>
            </div>
        </PlanDialog>}
    </section>;
}
