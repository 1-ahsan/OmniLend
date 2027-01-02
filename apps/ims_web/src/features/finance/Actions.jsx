import { useCallback, useRef, useState } from 'react';
import { useBeforeUnload, useBlocker } from 'react-router-dom';
import PlanDialog from '../product/components/PlanDialog.jsx';
import { minorUnits } from '../purchase/utils/amounts.js';
import { field, primary } from '../sales/Picker.jsx';
import { amount } from '../sales/sales.js';
import { execute, intent, reconcile, unresolved } from './actions.js';

const labels = {
    record: 'Record payment', deliver: 'Deliver sale', cancelSale: 'Cancel sale',
    confirm: 'Confirm payment', void: 'Void payment', reverse: 'Reverse payment',
    request: 'Request cash', initiate: 'Initiate handover', withdraw: 'Withdraw request',
    cancel: 'Cancel handover', 'hand-over': 'Acknowledge physical handover', decide: 'Submit counted cash',
};
const advice = {
    record: 'Recording creates a pending payment. Open the payment to confirm the funds.',
    confirm: 'Confirm only after receiving the funds. This can deliver stock and allocate money to installments.',
    deliver: 'Confirm physical delivery of this zero-upfront sale.',
    cancelSale: 'Cancel this undelivered sale. This action is final.',
    reverse: 'This can reopen installments and reduce operator custody.',
    'hand-over': 'Acknowledge only after physically handing the cash to the requesting Manager.',
    initiate: 'Confirm the intended Manager and amount. Pending handovers reserve your cash.',
    request: 'The Operator must acknowledge physically handing over the cash before you can decide.',
};

function ActionDialog({ action, input, close, refresh }) {
    const [previous] = useState(() => unresolved(action, input));
    const retry = useRef(previous);
    const [value, change] = useState(() => previous ? JSON.parse(previous.body).amount ?? '' : '');
    const [verified, verify] = useState(false);
    const [busy, saving] = useState(false);
    const [error, report] = useState('');
    const [uncertain, lock] = useState(!!previous);
    const pending = useRef(false);
    const blocked = busy || uncertain;
    const blocker = useBlocker(() => blocked);
    useBeforeUnload(useCallback(event => {
        if (blocked) { event.preventDefault(); event.returnValue = ''; }
    }, [blocked]));
    const reason = ['cancelSale', 'void', 'reverse'].includes(action);
    const counted = action === 'decide';
    const mismatch = counted && value && minorUnits(value) !== minorUnits(input.row.amount);
    const endpoint = { ...input, value };
    const reload = () => refresh('Check transaction history and balances before retrying. The outcome is unconfirmed.');
    async function submit(event) {
        event.preventDefault();
        if (pending.current) return;
        try { intent(action, endpoint); } catch (e) { report(e.message); return; }
        pending.current = true;
        verify(false);
        saving(true);
        report('');
        try {
            const result = await execute(action, endpoint, retry);
            refresh('Updated' + (result.status ? ' · ' + result.status : '') + '.', result, action);
        } catch (e) {
            if (retry.current) {
                lock(true);
                report('Outcome unknown. Retry the same request or check history first.');
            } else if (e.status === 409) {
                refresh('Conflict. Review the latest obligations, transfer state and available balances before proceeding.');
            } else if (e.status === 403 || e.status === 404) {
                refresh('Transaction or employee unavailable. Check current access.');
            } else if (e.status === 400) {
                report('Check the amount, employee or reason and try again.');
            } else reload();
        } finally {
            pending.current = false;
            saving(false);
        }
    }
    return <PlanDialog title={labels[action]} onCancel={() => { if (!blocked) close(); }}>
        <form className="space-y-4 text-sm" onSubmit={submit}>
            {advice[action] && <p>{advice[action]}</p>}
            {input.row?.amount && <p>Transaction amount · {amount(input.row.amount)}</p>}
            {input.counterpart && <p className="wrap-anywhere">Employee · {input.name || input.counterpart}</p>}
            {reason ? <label className="block">Reason<textarea required disabled={blocked} className={field + ' block w-full'}
                maxLength={500} value={value} onChange={e => change(e.target.value)} /></label> :
                ['record', 'request', 'initiate', 'decide'].includes(action) && <label className="block">
                    {counted ? 'Cash physically counted' : 'Amount'}
                    <input className={field + ' block w-full'} value={value} inputMode="decimal" required
                        disabled={blocked} onChange={e => change(e.target.value)} />
                </label>}
            {counted && <p className="font-medium">{mismatch
                ? 'A different count rejects the handover. Custody will not transfer.'
                : 'Only an exact count confirms receipt and transfers custody.'}</p>}
            {uncertain && <div className="space-y-2 rounded border border-amber-300 p-3">
                <p>Earlier submission unconfirmed. Refresh records and check the outcome before starting another transaction.</p>
                <label className="flex gap-2"><input type="checkbox" disabled={busy} checked={verified}
                    onChange={event => verify(event.target.checked)} />
                    I checked the records and resolved this submission.
                </label>
                <button type="button" disabled={!verified || busy} className="underline disabled:opacity-50" onClick={() => {
                    reconcile(action, input, retry.current);
                    refresh('Previous submission marked as checked. Review current balances before proceeding.');
                }}>Close verified attempt</button>
            </div>}
            {error && <p role="alert">{error}</p>}
            <div className="flex flex-wrap gap-3">
                <button className={primary} disabled={busy}>
                    {busy ? 'Saving…' : uncertain ? 'Retry unchanged' : mismatch ? 'Reject with this count' : labels[action]}
                </button>
                <button type="button" disabled={busy} onClick={uncertain ? reload : close}>
                    {uncertain ? 'Refresh records' : 'Go back'}
                </button>
            </div>
            {blocker.state === 'blocked' && <button type="button" onClick={blocker.reset}>Stay and check this transaction</button>}
        </form>
    </PlanDialog>;
}

export default function Actions({ actions, refresh, ...input }) {
    const [action, select] = useState(null);
    return <div className="flex flex-wrap gap-2">
        {actions.map(name => <button key={name} className={primary} onClick={() => select(name)}>{labels[name]}</button>)}
        {action && actions.includes(action) && <ActionDialog action={action} input={input} close={() => select(null)}
            refresh={(...args) => { select(null); refresh(...args); }} />}
    </div>;
}
