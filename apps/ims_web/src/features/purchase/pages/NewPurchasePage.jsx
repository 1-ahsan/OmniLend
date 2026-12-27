import { BackLink } from '../../../shared/components/RecordLink.jsx';
import { useSavedRecord } from '../../../shared/hooks/useDirectoryState.js';
import { directoryPath } from '../../../shared/utils/navigation.js';
import { canEditRecord } from '../../auth/utils/portalAccess.js';
import { useContext, useCallback, useRef, useState } from 'react';
import { Link, useParams, useBeforeUnload, useBlocker } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { getSession, hasPermission } from '../../auth/utils/authSession.js';
import PlanDialog from '../../product/components/PlanDialog.jsx';
import PurchaseFields from '../components/PurchaseFields.jsx';
import PurchaseInfo from '../components/PurchaseInfo.jsx';
import { validatePurchase, blankUnit, purchaseBody } from '../validation/purchase.js';
import { getPurchase, savePurchase } from '../services/purchaseService.js';
import { PurchaseQueue } from '../utils/purchaseQueue.js';
import usePurchaseData from '../hooks/usePurchaseData.js';

function blankLine(key) {
    return { key, product: null, quantity: '1', cost: '', units: [blankUnit()] };
}

export default function NewPurchasePage() {
    const { id } = useParams();
    return (
        <AppLayout title={id ? 'Update Purchase' : 'New Purchase'}>
            {id ? <Existing key={id} id={id} /> : <Editor />}
        </AppLayout>
    );
}

function Existing({ id }) {
    const { data, loading, error, retry } = usePurchaseData(getPurchase, id);
    if (loading) return <p role="status">Loading purchase…</p>;
    if (error) return <p role="alert">{error} <button onClick={retry}>Retry</button></p>;
    const correction = data.status === 'received' && getSession().user.accountType === 'tenant_manager';
    if (!canEditRecord('purchase', correction) || (!correction && !['pending_approval', 'rejected'].includes(data.status))) {
        return <p>Access denied or purchase no longer editable. <Link to=".." relative="path">Back to purchase</Link></p>;
    }
    return <Editor original={data} correction={correction} />;
}

function Editor({ original, correction = false }) {
    const { user } = getSession();
    const manager = user.accountType === 'tenant_manager';
    const queue = useContext(PurchaseQueue);
    const title = correction ? 'Correct Purchase' : original ? 'Edit Purchase' : 'New Purchase';
    const request = useRef(null);
    const sending = useRef(false);
    const [conflict, setConflict] = useState(false);
    const savedRecord = useSavedRecord('purchases');
    const nextKey = useRef(original?.lines.length ?? 1);
    const saved = useRef(false);
    const [draft, setDraft] = useState(() => original ? {
        id: original.id, vendor: original.vendor, branch: original.branch, date: original.date,
        reason: '', correction, notes: original.notes ?? '',
        lines: original.lines.map(line => ({
            ...line, units: line.units.map(unit => ({ ...unit, imeis: unit.imeis.join(', ') })),
        })),
    } : {
        vendor: null, branch: user.branchId, date: '', notes: '', lines: [blankLine(0)],
    });
    const [dirty, setDirty] = useState(false);
    const [review, setReview] = useState(false);
    const [checked, setChecked] = useState(false);
    const [failure, setFailure] = useState('');
    const [saving, setSaving] = useState(false);
    const blocker = useBlocker(() => dirty && !saved.current);
    useBeforeUnload(useCallback(event => {
        if (dirty && !saved.current) {
            event.preventDefault();
            event.returnValue = true;
        }
    }, [dirty]));
    const inlineDenied = draft.inline && !hasPermission('vendor:create');
    const errors = checked ? validatePurchase(draft) : {};

    function change(values) {
        setDraft(current => ({ ...current, ...values }));
        setDirty(true);
        setConflict(false);
        setFailure('');
    }

    async function submit(event) {
        event.preventDefault();
        if (sending.current || inlineDenied) return;
        setChecked(true);
        if (Object.keys(validatePurchase(draft)).length) return;
        if (!review) {
            setFailure('');
            setReview(true);
            window.scrollTo(0, 0);
            return;
        }
        sending.current = true;
        setSaving(true);
        setFailure('');
        try {
            const body = purchaseBody(draft, original);
            if (!original && request.current?.payload !== JSON.stringify(body)) {
                request.current = { payload: JSON.stringify(body), key: crypto.randomUUID() };
            }
            const purchase = await savePurchase(original?.id, correction ? 'corrections' : '', body, request.current?.key);
            saved.current = true;
            queue?.retry();
            savedRecord(purchase.id, original, original ? 'Purchase updated.' : 'Purchase submitted.');
        } catch (error) {
            setConflict(Boolean(original && error.status === 409));
            setFailure(!original && !error.status
                ? error.message + ' Submission unconfirmed. Check the directory before changing the draft. An unchanged retry uses the same request key.'
                : error.message);
            sending.current = false;
            setSaving(false);
        }
    }

    return (
        <>
            <form noValidate onSubmit={submit} className="space-y-5 text-sm wrap-anywhere text-gray-800">
                <h1 className="text-xl font-semibold">{review ? 'Review Purchase' : title}</h1>
                {inlineDenied && <p role="alert">Vendor creation access revoked. Select an existing vendor.</p>}
                {review && !inlineDenied ? <>
                    <PurchaseInfo purchase={draft} />
                    {!original && <p>{manager ? 'The server approves and receives this purchase automatically.' :
                        'This purchase will be submitted for manager approval.'}</p>}
                </> : <PurchaseFields manager={manager} draft={draft} change={change} errors={errors}
                    add={() => change({ lines: [...draft.lines, blankLine(nextKey.current++)] })} />}
                {!!Object.keys(errors).length && <div role="alert" className="text-red-700">
                    {[errors.vendor, errors.branch, errors.date, errors.lines, errors.reason, errors.notes].filter(Boolean).map(text => <p key={text}>{text}</p>)}
                    {Object.keys(errors).some(key => /^\d/.test(key)) && <p>Correct the highlighted line items.</p>}
                </div>}
                {failure && <p role="alert" className="text-red-700">{failure}</p>}
                {conflict && <Link className="text-blue-700" to=".." relative="path">Reload latest purchase</Link>}
                <div className="flex flex-wrap items-center justify-end gap-4">
                    <BackLink fallback={original ? '..' : directoryPath('purchases')}>Cancel</BackLink>
                    {review && <button disabled={saving} type="button" onClick={() => setReview(false)}>Edit purchase</button>}
                    <button type="submit" disabled={saving || inlineDenied}
                        className="rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50">
                        {saving ? 'Submitting…' : review ? (original ? 'Save Changes' : 'Submit Purchase') : 'Review Purchase'}
                    </button>
                </div>
                {blocker.state === 'blocked' && (
                    <PlanDialog title={saving ? 'Submission in progress' : 'Discard unsaved purchase?'} onCancel={blocker.reset}>
                        <div className="flex justify-end gap-4">
                            <button type="button" onClick={blocker.reset}>Stay</button>
                            {!saving && <button type="button" className="text-red-700" onClick={blocker.proceed}>Discard changes</button>}
                        </div>
                    </PlanDialog>
                )}
            </form>
        </>
    );
}
