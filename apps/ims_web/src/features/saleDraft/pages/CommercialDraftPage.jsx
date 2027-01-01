import { useRef, useState, useSyncExternalStore } from 'react';
import Approval from '../../sales/Approval.jsx';
import { canApprove } from '../../sales/sales.js';
import { canOpen } from '../../auth/utils/portalAccess.js';
import { useParams } from 'react-router-dom';
import { BackLink } from '../../../shared/components/RecordLink.jsx';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { directoryPath } from '../../../shared/utils/navigation.js';
import { hasPermission, permissionState, sessionRevision, subscribeSession } from '../../auth/utils/authSession.js';
import usePurchaseData from '../../purchase/hooks/usePurchaseData.js';
import CommercialStock from '../components/CommercialStock.jsx';
import { loadCommercial, loadPolicy, saveCommercial } from '../services/commercialService.js';

const field = 'block w-full rounded-md border border-gray-300 bg-white px-3 py-2';
const primary = 'rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50';

function Terms({ id, draft, duration, refresh }) {
    const [reviewing, setReviewing] = useState(false);
    const inventory = hasPermission('inventory:view');
    const [form, setForm] = useState(draft.form);
    const [editing, edit] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, report] = useState('');
    const [uncertain, lock] = useState(false);
    const pending = useRef(false);
    const retry = useRef(null);
    const change = update => { setForm({ ...form, ...update }); report(''); };

    async function save() {
        if (pending.current) return;
        pending.current = true;
        setBusy(true);
        report('');
        try {
            await saveCommercial(id, draft.version, form, duration, retry);
            refresh('Saved. Review the refreshed quote.');
        } catch (failure) {
            if ([403, 404, 409].includes(failure.status)) {
                refresh(failure.status === 409 ? 'Conflict. Review the latest draft and policies before editing again.'
                    : 'Update unavailable. Checking current access.');
            } else if (retry.current) {
                lock(true);
                report('Save outcome unknown. Retry unchanged or reload to verify the saved terms.');
            } else {
                lock(false);
                report(failure.status === 400 ? 'Check stock, pricing and installment terms against current policies.' : failure.message);
            }
        } finally {
            pending.current = false;
            setBusy(false);
        }
    }

    return <>
        <section className="space-y-2 rounded-md border border-gray-200 bg-white p-4">
            <h2 className="font-semibold">Saved quote · Version {draft.version}</h2>
            {!draft.quote ? <p>No quote available.</p> : <dl className="grid gap-3 sm:grid-cols-2">
                {draft.quote.map(([name, amount]) => <div key={name}><dt>{name}</dt>
                    <dd className="font-semibold tabular-nums">{amount}</dd></div>)}
            </dl>}
            {draft.schedule?.map(row => <p key={row.fromMonth}>Months {row.fromMonth}–{row.toMonth} · {row.amount} each</p>)}
        </section>
        <fieldset className="space-y-4" disabled={busy || uncertain}>
            <h2 className="font-semibold">{editing ? 'Proposed items' : 'Saved items'}</h2>
            {!form.items.length && <p>No items selected.</p>}
            {form.items.map((item, index) => <div key={index} className="flex justify-between gap-3">
                <div className="wrap-anywhere">{item.label || 'Product ' + item.productId}
                    {item.inventoryUnitId && <p>Unit {item.inventoryUnitId}</p>}</div>
                {editing && <button className="text-red-700"
                    onClick={() => change({ items: form.items.filter((_, i) => i !== index) })}>Remove</button>}
            </div>)}
            {!editing ? <>
                {form.mode && <p>Mode · {form.mode}{form.mode === 'installment' && form.months && ' · ' + form.months + ' months'}</p>}
                {!reviewing && canOpen('sale-drafts/:id/edit') && (inventory || form.items.length > 0) && <button className={primary} onClick={() => edit(true)}>Edit terms</button>}
            </> : <>
                {inventory ? <CommercialStock items={form.items} add={item => change({ items: [...form.items, item] })} />
                    : <p>Without inventory access you can only remove all items and clear the terms.</p>}
                <p>Saving replaces the commercial terms. Confirm all items and the sale mode.
                    The server calculates the new quote after saving.</p>
                <div className="grid gap-3 sm:grid-cols-3">
                    <label>Sale mode<select className={field} value={form.mode} onChange={e => change({ mode: e.target.value })}>
                        <option value="">Choose mode</option><option value="cash">Cash</option>
                        <option value="installment">Installment</option>
                    </select></label>
                    {form.mode === 'installment' && <>
                        <label>Months for all items<input className={field} inputMode="numeric" value={form.months}
                            onChange={e => change({ months: e.target.value })} /></label>
                        <label>Down payment (optional)<input className={field} inputMode="decimal" value={form.downPayment}
                            onChange={e => change({ downPayment: e.target.value })} /></label>
                    </>}
                </div>
                {form.mode === 'installment' && <p>Blank months leave the quote incomplete. A blank down payment uses the current minimum.</p>}
                <button className="text-blue-700" onClick={() => { setForm(draft.form); report(''); edit(false); }}>Cancel edits</button>
            </>}
        </fieldset>
        {!editing && canApprove() && draft.quote && draft.form.mode && <>
            {reviewing ? <Approval id={id} terms={draft} refresh={refresh} />
                : <button className="ml-3 text-blue-700" onClick={() => setReviewing(true)}>Review for approval</button>}
        </>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {editing && <button className={primary} disabled={busy || (!form.items.length && !draft.form.items.length) || (!inventory && form.items.length > 0)} onClick={save}>
            {busy ? 'Saving…' : uncertain ? 'Retry unchanged' : !form.items.length ? 'Clear commercial terms' : 'Save terms and refresh quote'}
        </button>}
        {uncertain && <button className="ml-4 text-blue-700" disabled={busy} onClick={() => refresh('Verify saved terms before proceeding.')}>Reload</button>}
    </>;
}

function Policy({ title, result, children }) {
    if (!result.id && !result.error) return null;
    return <div><h3 className="font-semibold">{title}</h3>
        {result.error ? <p>Policy unavailable. The server validates changes.</p> :
            result.data ? children(result.data) : <p>No policy configured.</p>}</div>;
}

const readPolicy = name => name ? loadPolicy(name) : null;

function Workspace({ id }) {
    const draft = usePurchaseData(loadCommercial, id);
    const pricing = usePurchaseData(readPolicy, hasPermission('commercial-pricing:view') ? 'commercial-pricing' : null);
    const duration = usePurchaseData(readPolicy, hasPermission('installment-duration:view') ? 'installment-duration' : null);
    const [notice, notify] = useState('');
    function refresh(message) {
        notify(message);
        draft.retry();
        pricing.retry();
        duration.retry();
    }
    if (draft.loading || pricing.loading || duration.loading) return <p role="status">Loading terms…</p>;
    if (draft.error) return <p role="alert">Commercial terms unavailable. <button className="underline"
        onClick={() => refresh('')}>Retry</button></p>;
    return <>
        {notice && <p role="status">{notice}</p>}
        <Policy title="Effective pricing" result={pricing}>{([cash, installment, down]) =>
            <p>Minimum markup on cost · Cash {cash}% · Installment {installment}%<br />
                Minimum down payment · {down}% of selling price</p>}</Policy>
        <Policy title="Installment duration" result={duration}>{p =>
            <p>{p.minimumMonths}–{p.maximumMonths} months</p>}</Policy>
        <Terms id={id} draft={draft.data} duration={duration.data} refresh={refresh} />
    </>;
}

export default function CommercialDraftPage() {
    const { id } = useParams();
    const { permissions } = useSyncExternalStore(subscribeSession, permissionState);
    return <AppLayout title="Commercial terms">
        <div className="max-w-3xl space-y-4 text-sm">
            <BackLink fallback={directoryPath('sale-drafts')} />
            <h1 className="text-xl font-semibold">Commercial terms</h1>
            <Workspace key={JSON.stringify([id, sessionRevision(), permissions])} id={id} />
        </div>
    </AppLayout>;
}
