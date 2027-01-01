import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { homePath, validReference } from '../../shared/utils/navigation.js';
import { hasPermission } from '../auth/utils/authSession.js';
import { canOpen } from '../auth/utils/portalAccess.js';
import usePurchaseData from '../purchase/hooks/usePurchaseData.js';
import { getDraft } from '../saleDraft/services/saleDraftService.js';
import Picker, { field, primary, Read } from './Picker.jsx';
import { agents, approve, employees, identity } from './sales.js';

function PersonReview({ id, checked, review }) {
    const result = usePurchaseData(identity, id);
    return <Read result={result}>{person => <label className="flex gap-2">
        <input type="checkbox" checked={checked === person.version}
            onChange={event => review(event.target.checked ? person.version : undefined)} />
        Reviewed {person.name} · {person.phone} · Version {person.version}
    </label>}</Read>;
}

function Review({ draft, terms, refresh }) {
    const [agent, choose] = useState(null);
    const [employee, select] = useState(null);
    const [referral, enter] = useState('');
    const [reviewed, review] = useState({});
    const [confirmed, confirm] = useState(false);
    const [busy, setBusy] = useState(false);
    const [sale, setSale] = useState(null);
    const pending = useRef(false);
    if (sale) return <p role="status">Sale approved. {canOpen('sales') ?
        <Link className="text-blue-700" to={homePath() + '/sales/' + sale}>View sale</Link> : 'Return to the draft list.'}</p>;
    if (draft.version !== terms.version) return <button className="text-blue-700" onClick={() => refresh('Draft changed.')}>Reload changed draft</button>;
    if (!draft.buyer) return <p>Add a buyer before approval.</p>;
    const installment = terms.form.mode === 'installment';
    if (installment && !canOpen('recovery')) return <p>Agent selection requires sales access.</p>;
    const people = [draft.buyer, ...draft.guarantors];
    const ready = confirmed && people.every(person => !person.id || Number.isSafeInteger(reviewed[person.id]))
        && (!installment || agent) && (!referral || validReference(referral));

    async function submit(event) {
        event.preventDefault();
        if (!ready || pending.current) return;
        pending.current = true;
        setBusy(true);
        try {
            setSale(await approve(draft, terms, reviewed, agent?.id, referral));
        } catch (error) {
            refresh(error.status === 409 ? 'Approval conflict. Review current terms, people, stock and corrections.'
                : error.status === 404 ? 'Draft or employee unavailable. Review the latest selections.'
                : error.status === 400 ? 'Check participants, agent and referring employee.'
                : 'Approval unconfirmed. Check sales before trying again.');
        } finally {
            setBusy(false);
            pending.current = false;
        }
    }

    return <form onSubmit={submit}>
        <fieldset className="space-y-4" disabled={busy}>
            <legend className="font-semibold">Review {draft.number} · Version {draft.version}</legend>
            {people.map((person, i) => <div key={person.id ?? i}>
                <p>{i ? 'Guarantor ' + i : 'Buyer'} · {person.name} · {person.phone}</p>
                {person.id ? <PersonReview id={person.id} checked={reviewed[person.id]}
                    review={value => { confirm(false); review({ ...reviewed, [person.id]: value }); }} /> : <p>Provisional profile</p>}
            </div>)}
            {installment && <Picker label="Recovery Agent (required)" load={agents} choose={row => { confirm(false); choose(row); }} selected={agent} />}
            {hasPermission('employee:view') && <Picker label="Referring branch employee (optional)" load={employees}
                selected={employee} choose={row => { confirm(false); select(row); enter(row?.id ?? ''); }} empty="None" />}
            <label className="block">Referring employee ID (optional, including other branches)
                <input className={field + ' block w-full'} value={referral} autoComplete="off" spellCheck={false}
                    onChange={event => { confirm(false); select(null); enter(event.target.value.trim().toLowerCase()); }} />
            </label>
            <p>For another branch, enter the active employee’s UUID from this organization. The server checks eligibility at approval.</p>
            {referral && !validReference(referral) && <p role="alert">Enter an employee UUID.</p>}
            <label className="flex gap-2"><input type="checkbox" required checked={confirmed} onChange={event => confirm(event.target.checked)} />
                I reviewed this sale, the saved quote and all participants. Approve and reserve stock.
            </label>
            <button className={primary} disabled={!ready || busy}>{busy ? 'Approving…' : 'Approve sale'}</button>
        </fieldset>
    </form>;
}

export default function Approval({ id, terms, refresh }) {
    const draft = usePurchaseData(getDraft, id);
    return <section className="rounded-md border border-gray-200 bg-white p-4">
        <Read result={draft}>{data => <Review draft={data} terms={terms} refresh={refresh} />}</Read>
    </section>;
}
