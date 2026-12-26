import { BackLink } from '../../../shared/components/RecordLink.jsx';
import { useSavedRecord } from '../../../shared/hooks/useDirectoryState.js';
import { directoryPath } from '../../../shared/utils/navigation.js';
import { useCallback, useRef, useState } from 'react';
import { useBeforeUnload, useBlocker } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { sessionRevision } from '../../auth/utils/authSession.js';
import PlanDialog from '../../product/components/PlanDialog.jsx';
import { productLabel } from '../../purchase/utils/productLabel.js';
import { useTransfers } from '../hooks/useTransfers.js';
import { saveTransfer } from '../services/transferService.js';
import { validateLines } from '../validation/transfer.js';
import TransferInfo from '../components/TransferInfo.jsx';
import TransferLine from '../components/TransferLine.jsx';
import TransferState from '../components/TransferState.jsx';

const field = 'mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2';

export default function TransferRequestPage() {
    const result = useTransfers('options');
    return (
        <AppLayout title="New Transfer Request">
            <div className="space-y-4 text-sm text-gray-800 wrap-anywhere">
                <BackLink fallback={directoryPath('stock-transfers')} />
                {result.data ? <RequestForm pairs={result.data.pairs} /> : <TransferState result={result} />}
            </div>
        </AppLayout>
    );
}

function RequestForm({ pairs }) {
    const savedRecord = useSavedRecord('stock-transfers');
    const [source, setSource] = useState('');
    const destination = pairs[0]?.destination.id;
    const [entries, setEntries] = useState(new Map());
    const [reason, setReason] = useState('');
    const retry = useRef(null);
    const [revision] = useState(sessionRevision);
    const [review, setReview] = useState(false);
    const [checked, setChecked] = useState(false);
    const [failure, setFailure] = useState('');
    const [stale, setStale] = useState(false);
    const [busy, setBusy] = useState(false);
    const saving = useRef(false);
    const saved = useRef(false);
    const dirty = Boolean(source || reason);
    const blocker = useBlocker(() => dirty && !saved.current);
    useBeforeUnload(useCallback(event => {
        if (dirty && !saved.current) {
            event.preventDefault();
            event.returnValue = true;
        }
    }, [dirty]));

    const sources = new Map(pairs.map(pair => [pair.source.id, pair.source.name]));
    const destinations = pairs.filter(pair => pair.source.id === source);
    const pair = destinations.find(item => item.destination.id === destination);
    const result = pair && validateLines(pair, entries);
    const validReason = !reason || Boolean(reason.trim());
    function change(id, entry) {
        const next = new Map(entries);
        if (entry) next.set(id, entry);
        else next.delete(id);
        setEntries(next);
    }
    async function submit(event) {
        event.preventDefault();
        setChecked(true);
        if (!pair || result.message || !validReason || stale || saving.current) return;
        if (!review) {
            setReview(true);
            window.scrollTo(0, 0);
            return;
        }
        saving.current = true;
        setBusy(true);
        setFailure('');
        try {
            const response = await saveTransfer(null, 'create', {
                sourceBranchId: source, ...(reason.trim() && { reason: reason.trim() }),
                items: result.items.map(item => ({ productId: item.product.id, quantity: item.quantity })),
            }, retry, revision);
            if (!response?.id) throw new Error('Check the directory before retrying. Submission could not be confirmed.');
            saved.current = true;
            savedRecord(response.id, false);
        } catch (error) {
            setFailure(error.message || 'Unable to submit the request.');
            setStale(error.status === 409);
            saving.current = false;
            setBusy(false);
        }
    }
    if (!pairs.length) return <p>No eligible transfer routes are available.</p>;
    return (
        <form noValidate onSubmit={submit} className="space-y-4">
            <h1 className="text-xl font-semibold">{review ? 'Review Transfer' : 'New Transfer Request'}</h1>
            {review ? <TransferInfo draft record={{
                source: pair.source, destination: pair.destination, lines: result.items, quantity: String(result.total),
                reason: reason.trim(),
            }} /> : <>
                <section className="grid gap-4 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-2">
                    <label>Source branch
                        <select className={field} value={source} disabled={entries.size > 0}
                            onChange={event => { setSource(event.target.value); }}>
                            <option value="">Select source</option>
                            {[...sources].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                        </select>
                        {checked && !source && <span className="text-red-700">Choose a source.</span>}
                    </label>
                    <label>Destination branch
                        <select className={field} value={source ? destination : ''} disabled>
                            <option value="">Select destination</option>
                            {destinations.map(({ destination: branch }) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                        </select>
                        {checked && !destination && <span className="text-red-700">Choose a destination.</span>}
                    </label>
                    {entries.size > 0 && <p className="text-gray-600 sm:col-span-2">Remove selected products to change branches.</p>}
                    <label>Transfer reason (optional)<textarea maxLength={500} className={field} value={reason} onChange={event => setReason(event.target.value)} />
                        {checked && !validReason && <span className="text-red-700">Explain why stock is needed.</span>}
                    </label>
                </section>
                {pair && <>
                    <label className="block">Add product
                        <select className={field} value="" aria-label="Add product" onChange={event => {
                            const line = pair.lines.find(row => String(row.product.id) === event.target.value);
                            if (line) change(line.product.id, { quantity: '1' });
                        }}>
                            <option value="">{pair.lines.length ? 'Select eligible product' : 'No eligible products'}</option>
                            {pair.lines.map(({ product }) => <option key={product.id} disabled={entries.has(product.id)}
                                value={product.id}>{productLabel(product)}</option>)}
                        </select>
                    </label>
                    {pair.lines.filter(line => entries.has(line.product.id)).map(line => (
                        <TransferLine key={line.product.id} line={line}
                            entry={entries.get(line.product.id)} change={entry => change(line.product.id, entry)}
                            error={result.errors.get(line.product.id)} />
                    ))}
                    {checked && result.message && <p role="alert" className="text-red-700">{result.message}</p>}
                </>}
            </>}
            {failure && <p role="alert" className="text-red-700">{failure}</p>}
            {stale && <p>Availability changed. Reopen the request form to check current stock.</p>}
            <div className="flex flex-wrap items-center justify-end gap-4">
                <BackLink fallback={directoryPath('stock-transfers')}>Cancel</BackLink>
                {review && <button type="button" disabled={busy} onClick={() => setReview(false)}>Edit request</button>}
                <button type="submit" disabled={busy || stale} className="rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50">
                    {busy ? 'Submitting…' : review ? 'Submit Request' : 'Review Transfer'}
                </button>
            </div>
            {blocker.state === 'blocked' && <PlanDialog title={busy ? 'Submitting request' : 'Discard unsaved request?'} onCancel={blocker.reset}>
                <div className="flex justify-end gap-4">
                    <button type="button" onClick={blocker.reset}>Stay</button>
                    {!busy && <button type="button" className="text-red-700" onClick={blocker.proceed}>Discard changes</button>}
                </div>
            </PlanDialog>}
        </form>
    );
}
