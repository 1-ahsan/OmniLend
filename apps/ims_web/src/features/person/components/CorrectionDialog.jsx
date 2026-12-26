import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import PlanDialog from '../../product/components/PlanDialog.jsx';
import { subscribeSession } from '../../auth/utils/authSession.js';
import { allowed, fields, proposal, reasons } from '../utils/correction.js';
import { readCorrection, submitCorrection } from '../services/correctionService.js';

const labels = { create: 'Submit correction', update: 'Save changes', approve: 'Approve', reject: 'Reject', withdraw: 'Withdraw' };
const button = 'rounded-md border border-gray-300 px-3 py-2 disabled:opacity-50';

function ChangeFields({ previous = {} }) {
    const [removed, setRemoved] = useState({});
    return <>
        <p>Enter only proposed values. Removing a proposal keeps the approved value.</p>
        {Object.entries(fields).map(([key, [label, limit]]) => <div key={key}>
            <label>{label}
                <input name={key} maxLength={limit} defaultValue={previous[key] ?? ''} disabled={removed[key]}
                    className="mt-1 w-full rounded-md border border-gray-300 p-2 disabled:bg-gray-100" />
            </label>
            {Object.hasOwn(previous, key) && <label className="flex items-center gap-2">
                <input type="checkbox" name={'remove-' + key}
                    onChange={event => setRemoved({ ...removed, [key]: event.target.checked })} />
                Remove proposed change
            </label>}
        </div>)}
    </>;
}

function Comparison({ detail }) {
    return <dl className="space-y-3">
        {Object.entries(fields).filter(([key]) => Object.hasOwn(detail.changes, key)).map(([key, [label]]) =>
            <div key={key} className="wrap-anywhere">
                <dt className="font-semibold">{label}</dt>
                {detail.current && <dd>Current — {detail.current[key] ?? '—'}</dd>}
                <dd>Proposed — {detail.changes[key]}</dd>
            </div>)}
    </dl>;
}

export default function CorrectionDialog({ row, mode, finish }) {
    const [action, setAction] = useState(mode);
    const [detail, setDetail] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const active = useRef(false);
    const sending = useRef(false);

    useLayoutEffect(() => {
        active.current = true;
        function clear() {
            active.current = false;
            finish();
        }
        const unsubscribe = subscribeSession(clear);
        window.addEventListener('pagehide', clear);
        return () => {
            active.current = false;
            unsubscribe();
            window.removeEventListener('pagehide', clear);
        };
    }, [finish]);

    useEffect(() => {
        if (mode !== 'review') return;
        let current = true;
        Promise.resolve().then(() => current && active.current ? readCorrection(row) : null).then(value => {
            if (value && current && active.current && allowed('detail')) setDetail(value);
        }, failure => {
            if (current && active.current) finish(failure.message, true, row.personId);
        });
        return () => { current = false; };
    }, [mode, row, finish]);

    async function submit(event) {
        event.preventDefault();
        if (sending.current || !allowed(action)) return;
        if (action === 'approve' && (!detail?.current || detail.current.version !== detail.personVersion)) return;
        sending.current = true;
        setBusy(true);
        setError('');
        try {
            const form = new FormData(event.currentTarget);
            const input = ['create', 'update'].includes(action)
                ? proposal(form, detail?.changes) : { reasonCode: form.get('reasonCode') };
            const result = await submitCorrection(action, detail || row, input);
            if (active.current) finish('Correction status — ' + result.status, false, result.personId);
        } catch (failure) {
            if (!active.current) return;
            if (failure.status && failure.status !== 400) finish(failure.message, true, row.personId);
            else setError(failure.message);
        } finally {
            sending.current = false;
            if (active.current) setBusy(false);
        }
    }

    function close() {
        active.current = false;
        finish(sending.current ? 'Request in progress. Refresh to check its outcome.' : '');
    }

    return <PlanDialog title={labels[action] || 'Review correction'} onCancel={close}>
        <form autoComplete="off" method="post" onSubmit={submit} className="space-y-4 text-sm">
            <button type="button" className="text-blue-700" onClick={close}>Hide and close</button>
            {mode !== 'create' && <p className="wrap-anywhere">Person {row.personId} · Request version {row.version}</p>}
            <fieldset disabled={busy} className="max-h-[60vh] space-y-3 overflow-auto">
                {action === 'review' && !detail && <p role="status">Loading proposal…</p>}
                {detail && action !== 'update' && <Comparison detail={detail} />}
                {['create', 'update'].includes(action) && <ChangeFields previous={detail?.changes} />}
                {action === 'reject' && <label>Reason
                    <select name="reasonCode" className="block w-full rounded-md border p-2">
                        <option value="">No reason specified</option>
                        {reasons.map(code => <option key={code} value={code}>{code.replaceAll('_', ' ')}</option>)}
                    </select>
                </label>}
                {action === 'review' && detail && <div className="flex flex-wrap gap-2">
                    {['update', 'withdraw', 'approve', 'reject'].filter(allowed).map(code =>
                        <button type="button" key={code} className={button} onClick={() => setAction(code)}
                            disabled={code === 'approve' && (!detail.current || detail.current.version !== detail.personVersion)}>
                            {code === 'update' ? 'Edit' : labels[code]}
                        </button>)}
                </div>}
                {action !== 'review' && <button type="submit" className={button}>
                    {busy ? 'Submitting…' : 'Confirm — ' + labels[action]}
                </button>}
            </fieldset>
            {error && <p role="alert" className="text-red-700">{error}</p>}
        </form>
    </PlanDialog>;
}
