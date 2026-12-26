import { useSelection } from '../../../shared/hooks/useDirectoryState.js';
import { BackLink } from '../../../shared/components/RecordLink.jsx';
import { useSavedRecord } from '../../../shared/hooks/useDirectoryState.js';
import { directoryPath } from '../../../shared/utils/navigation.js';
import { useCallback, useContext, useRef, useState } from 'react';
import { Link, useParams, useBeforeUnload, useBlocker } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import PlanDialog from '../../product/components/PlanDialog.jsx';
import { getSession } from '../../auth/utils/authSession.js';
import VendorPicker from '../../vendor/components/VendorPicker.jsx';
import { Pages } from '../../purchase/components/PurchaseList.jsx';
import { ReturnQueue, useReturns } from '../hooks/useReturns.js';
import { submitReturn } from '../services/returnService.js';
import { validateDraft } from '../validation/returnDraft.js';
import ReturnState from '../components/ReturnState.jsx';
import ReturnLine from '../components/ReturnLine.jsx';
import ReturnInfo from '../components/ReturnInfo.jsx';

const field = 'mt-1 block w-full min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2';

export default function CreateReturnPage() {
    const { id } = useParams();
    const state = useSelection();
    const [purchaseId, setPurchaseId] = useState(state?.purchaseId);
    const result = useReturns(id ? 'detail' : null, id);
    const original = result.data?.record;
    const title = id ? 'Edit Purchase Return' : 'Create Purchase Return';
    const editable = original?.status === 'rejected' && getSession().user.accountType === 'tenant_user';
    const selected = id ? original?.purchaseId : purchaseId;
    return (
        <AppLayout title={title}>
            <div className="space-y-4 text-sm text-gray-800 wrap-anywhere">
                <BackLink fallback={id ? '..' : directoryPath('purchase-returns')} />
                <h1 className="text-xl font-semibold">{title}</h1>
                {id && !original ? <ReturnState result={result} /> : id && !editable
                    ? <p role="alert">Only your rejected returns can be edited.</p>
                    : selected ? <Selection key={selected} purchaseId={selected} original={original}
                        change={() => setPurchaseId(null)} />
                    : <PurchasePicker choose={setPurchaseId} />}
            </div>
        </AppLayout>
    );
}

function PurchasePicker({ choose }) {
    const [vendor, setVendor] = useState(null);
    const [query, setQuery] = useState('');
    const [page, setPage] = useState(1);
    const result = useReturns('purchases', null, { page, q: query.trim(), vendorId: vendor?.id ?? '' });
    return (
        <section className="space-y-4 rounded-lg border border-gray-200 bg-white p-4">
            <VendorPicker settlement value={vendor} change={value => { setVendor(value); setPage(1); }} />
            <label className="block">Find received purchase
                <input type="search" placeholder="Purchase reference" maxLength={100} className={field}
                    value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} />
            </label>
            {!result.data ? <ReturnState result={result} /> : <>
                <select className={field} aria-label="Original purchase" value=""
                    onChange={event => choose(event.target.value)}>
                    <option value="">{result.data.rows.length ? 'Select received purchase' : 'No matching purchases'}</option>
                    {result.data.rows.map(row => <option key={row.id} value={row.id}>
                        {row.referenceNumber} · {row.vendor.name} · {row.purchaseDate}
                    </option>)}
                </select>
                <Pages page={page} setPage={setPage} pagination={result.data.pagination} />
            </>}
        </section>
    );
}

function Selection({ purchaseId, original, change }) {
    const result = useReturns('options', purchaseId);
    if (!result.data) return <ReturnState result={result} />;
    return <ReturnForm purchase={result.data} original={original} change={change} reload={result.retry} />;
}

function ReturnForm({ purchase, original, change, reload }) {
    const savedRecord = useSavedRecord('purchase-returns');
    const queue = useContext(ReturnQueue);
    const [reason, setReason] = useState(original?.reason ?? '');
    const [selected, setSelected] = useState(() => new Set(original?.units.map(unit => unit.inventoryUnitId)));
    const request = useRef(null);
    const [switching, setSwitching] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [review, setReview] = useState(false);
    const [checked, setChecked] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [stale, setStale] = useState(false);
    const saving = useRef(false);
    const saved = useRef(false);
    const blocker = useBlocker(() => dirty && !saved.current);
    useBeforeUnload(useCallback(event => {
        if (dirty && !saved.current) {
            event.preventDefault();
            event.returnValue = true;
        }
    }, [dirty]));

    const { record, errors, staleSelection } = validateDraft(purchase, selected, reason);
    function select(ids, checked) {
        const next = new Set(selected);
        for (const id of ids) {
            if (checked) next.add(id);
            else next.delete(id);
        }
        setSelected(next);
        setDirty(true);
    }

    async function submit(event) {
        event.preventDefault();
        if (saving.current || stale) return;
        setChecked(true);
        if (!record) return;
        if (!review) {
            setReview(true);
            window.scrollTo(0, 0);
            return;
        }
        saving.current = true;
        setBusy(true);
        setError('');
        try {
            const body = {
                ...(original ? { version: original.version } : { purchaseId: purchase.id }),
                reason: record.reason, units: record.units.map(({ serialNumber }) => ({ serialNumber })),
            };
            const payload = JSON.stringify(body);
            if (!original && request.current?.payload !== payload) {
                request.current = { payload, key: crypto.randomUUID() };
            }
            const result = await submitReturn(original?.id, body, request.current?.key);
            saved.current = true;
            queue?.retry();
            savedRecord(result.id, original, original ? 'Return updated. Resubmit it for approval.' : 'Return submitted.');
        } catch (failure) {
            if (failure.status === 409) setStale(true);
            setError(!original && (!failure.status || failure.status >= 500)
                ? failure.message + ' Check the directory before changing the selection. Unchanged retries reuse the same request key.'
                : failure.message);
            saving.current = false;
            setBusy(false);
        }
    }

    return (
        <form noValidate onSubmit={submit} className="space-y-4">
            {review ? <>
                <ReturnInfo record={record} draft />
                <p>{original ? 'Saving changes does not resubmit this return.' :
                    getSession().user.accountType === 'tenant_user' ? 'Manager approval is required.' :
                        'Confirming approves and processes this return immediately.'}</p>
            </> : <>
                <section className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
                    <p className="font-medium">{purchase.reference} · {purchase.vendor.name} · {purchase.date}</p>
                    {!original && <button type="button" className="text-blue-700"
                        onClick={() => dirty ? setSwitching(true) : change()}>Change purchase</button>}
                    <label className="block">Return reason<textarea className={field} required maxLength={500}
                        value={reason} onChange={event => { setReason(event.target.value); setDirty(true); }} /></label>
                </section>
                {!purchase.lines.some(line => line.returnable) && <p>No eligible units remain for this purchase.</p>}
                {purchase.lines.map(line => <ReturnLine key={line.id} line={line} selected={selected} change={select} />)}
                {!!selected.size && <button type="button" onClick={() => select(selected, false)}>Clear all selected units</button>}
                {staleSelection ?
                    <p role="alert">Some units are no longer eligible. Clear the selection and choose eligible units again.</p> : null}
                {checked && errors.map(message => <p key={message} role="alert" className="text-red-700">{message}</p>)}
            </>}
            {error && <p role="alert" className="text-red-700">{error}</p>}
            {stale && (original ? <Link to=".." relative="path">Reload return details</Link> :
                <button type="button" onClick={reload}>Discard draft and reload eligible units</button>)}
            {switching && <PlanDialog title="Discard this selection and reason?" onCancel={() => setSwitching(false)}>
                <div className="flex justify-end gap-4">
                    <button type="button" onClick={() => setSwitching(false)}>Stay</button>
                    <button type="button" onClick={change}>Discard and change purchase</button>
                </div>
            </PlanDialog>}
            <div className="flex flex-wrap items-center justify-end gap-4">
                <BackLink fallback={original ? '..' : directoryPath('purchase-returns')}>Cancel</BackLink>
                {review && <button type="button" disabled={busy} onClick={() => setReview(false)}>Edit return</button>}
                <button type="submit" disabled={busy || stale} className="rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50">
                    {busy ? 'Submitting…' : review ? (original ? 'Save changes' : 'Submit Return') : 'Review Return'}
                </button>
            </div>
            {blocker.state === 'blocked' && <PlanDialog title={busy ? 'Submitting return' : 'Discard unsaved return?'} onCancel={blocker.reset}>
                <div className="flex justify-end gap-4">
                    <button type="button" onClick={blocker.reset}>Stay</button>
                    {!busy && <button type="button" className="text-red-700" onClick={blocker.proceed}>Discard changes</button>}
                </div>
            </PlanDialog>}
        </form>
    );
}
