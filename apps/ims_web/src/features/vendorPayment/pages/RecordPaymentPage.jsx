import { BackLink } from '../../../shared/components/RecordLink.jsx';
import { useSavedRecord } from '../../../shared/hooks/useDirectoryState.js';
import { directoryPath } from '../../../shared/utils/navigation.js';
import { canEditRecord } from '../../auth/utils/portalAccess.js';
import { useCallback, useContext, useRef, useState } from 'react';
import { Link, useBeforeUnload, useBlocker, useParams } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import PlanDialog from '../../product/components/PlanDialog.jsx';
import { getSession } from '../../auth/utils/authSession.js';
import VendorPicker from '../../vendor/components/VendorPicker.jsx';
import { minorUnits } from '../../purchase/utils/amounts.js';
import { PaymentQueue, usePayments } from '../hooks/usePayments.js';
import { savePayment } from '../services/paymentService.js';
import { calculateAllocations, allocationRows } from '../utils/allocations.js';
import { validatePayment, methods, paymentBody } from '../validation/payment.js';
import Allocations from '../components/Allocations.jsx';
import PaymentInfo from '../components/PaymentInfo.jsx';
import PaymentState from '../components/PaymentState.jsx';

const field = 'mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 disabled:bg-gray-100';
export default function RecordPaymentPage({ allocate = false }) {
    const { id } = useParams();
    return (
        <AppLayout title={allocate ? 'Allocate Advance' : id ? 'Update Payment' : 'Record Payment'}>
            {id ? <Existing key={id + String(allocate)} id={id} allocate={allocate} /> : <Editor />}
        </AppLayout>
    );
}

function Existing({ id, allocate }) {
    const result = usePayments('detail', id);
    const payment = result.data?.payment;
    if (!payment) return <PaymentState result={result} />;
    const approved = payment.status === 'approved';
    const manager = getSession().user.accountType === 'tenant_manager';
    const allowed = allocate ? manager && approved && minorUnits(payment.availableAdvance) > 0n
        : (approved && manager) || ['pending_approval', 'rejected'].includes(payment.status);
    if (!allowed || (!allocate && !canEditRecord('vendor_payment', approved))) return <p role="alert">Access denied or payment no longer editable. <Link to=".." relative="path">Back to payment</Link></p>;
    return <Editor original={payment} allocate={allocate} />;
}

function Editor({ original, allocate = false }) {
    const { user } = getSession();
    const queue = useContext(PaymentQueue);
    const correcting = original?.status === 'approved' && !allocate;
    const title = allocate ? 'Allocate Advance' : correcting ? 'Correct Payment' : original ? 'Edit Payment' : 'Record Payment';
    const request = useRef(null);
    const [conflict, setConflict] = useState(false);
    const savedRecord = useSavedRecord('vendor-payments');
    const [draft, setDraft] = useState(() => ({
        vendor: original?.vendor ?? null, branchId: user.branchId,
        date: original?.paymentDate.slice(0, 10) ?? '',
        amount: allocate ? original.availableAdvance : original?.amount ?? '',
        method: original?.paymentMethod ?? '', externalReference: original?.reference ?? '',
        notes: original?.notes ?? '', reason: '',
        entries: new Map(allocate ? [] : original?.allocations.map(row => [row.purchaseId, row.amount])),
        confirmUnallocated: false,
    }));
    const [dirty, setDirty] = useState(false);
    const [checked, setChecked] = useState(false);
    const [review, setReview] = useState(null);
    const [failure, setFailure] = useState('');
    const [saving, setSaving] = useState(false);
    const submitting = useRef(false);
    const saved = useRef(false);
    const blocker = useBlocker(() => dirty && !saved.current);
    useBeforeUnload(useCallback(event => {
        if (dirty && !saved.current) {
            event.preventDefault();
            event.returnValue = true;
        }
    }, [dirty]));
    const result = usePayments(draft.vendor ? 'options' : null, draft.vendor?.id);
    const options = result.data && {
        ...result.data, purchases: allocationRows(result.data.purchases, original, allocate, draft.entries),
    };
    const calculation = calculateAllocations(draft.amount, options?.purchases ?? [], draft.entries);
    const errors = validatePayment(draft, calculation, original, allocate);
    const ready = !!options && !conflict;

    function change(values) {
        setDirty(true);
        setFailure('');
        setDraft(current => ({
            ...current,
            ...('entries' in values || 'amount' in values ? { confirmUnallocated: false } : {}),
            ...values,
        }));
    }

    function bind(key) {
        return {
            value: draft[key], className: field, 'aria-invalid': checked && Boolean(errors[key]),
            onChange: event => change({ [key]: key === 'amount' ? event.target.value.trim() : event.target.value }),
        };
    }

    async function submit(event) {
        event.preventDefault();
        if (submitting.current) return;
        setChecked(true);
        if (Object.keys(errors).length || !ready) return;
        if (!review) {
            setReview({
                vendor: draft.vendor, branch: options.branch, date: draft.date, method: draft.method,
                amount: draft.amount, notes: draft.notes.trim(), externalReference: draft.externalReference.trim(),
                allocations: calculation.allocations, reason: draft.reason.trim(),
            });
            window.scrollTo(0, 0);
            return;
        }
        submitting.current = true;
        setSaving(true);
        try {
            const body = paymentBody(review, original, allocate);
            const payload = JSON.stringify(body);
            if (!original && request.current?.payload !== payload) {
                request.current = { payload, key: crypto.randomUUID() };
            }
            const action = allocate ? 'allocations' : correcting ? 'corrections' : '';
            const payment = await savePayment(original?.id, action, body, request.current?.key);
            saved.current = true;
            queue?.retry();
            savedRecord(payment.id, original, allocate ? 'Advance allocated.' : correcting ? 'Payment corrected.' : original ? 'Payment updated.' : 'Payment recorded.');
        } catch (error) {
            setFailure(!original && (!error.status || error.status >= 500)
                ? error.message + ' Check the directory before changing this payment. An unchanged retry uses the same request key.'
                : error.message);
            if (error.status === 409) {
                setConflict(Boolean(original && error.message === 'Payment changed'));
                setReview(null);
                result.retry();
                setDraft(current => ({ ...current, confirmUnallocated: false }));
            }
            submitting.current = false;
            setSaving(false);
        }
    }

    return (
        <>
            <form noValidate onSubmit={submit} className="space-y-5 text-sm text-gray-800 wrap-anywhere">
                <h1 className="text-xl font-semibold">{review ? 'Review Payment' : title}</h1>
                {!original && <p>This records a vendor payment. It does not initiate a bank transfer.</p>}
                {conflict && <Link className="text-blue-700" to=".." relative="path">Reload latest payment</Link>}
                {correcting && <p>Correcting an approved payment updates financial records and notifies the owner.</p>}
                {allocate && <p>Allocate the available advance from {original.referenceNumber}. No new payment will be recorded.</p>}
                {review ? <>
                    <PaymentInfo payment={review} draft />
                    {!original && <p>{user.accountType === 'tenant_user' ? 'Manager approval is required.' : 'This payment will be approved automatically.'}</p>}
                    {original && <p>{title} · {original.referenceNumber}</p>}
                </> : <>
                    <section className="grid gap-4 rounded-lg border border-gray-200 bg-white p-5 sm:grid-cols-2">
                        <div className="min-w-0">
                            {original ? <p>Vendor · {original.vendor.name}</p> : <VendorPicker settlement value={draft.vendor} change={vendor => change({ vendor, entries: new Map(), method: '' })} />}
                            {checked && <p className="text-red-700">{errors.vendor}</p>}
                        </div>
                        <div>Branch<p className="mt-2">{options?.branch || user.branchId || 'No branch assigned'}</p></div>
                        <label>Payment date (UTC)<input type="date" disabled={allocate} {...bind('date')} />
                            {checked && <span className="text-red-700">{errors.date}</span>}
                        </label>
                        <label>{allocate ? 'Available advance' : 'Payment amount'}<input disabled={allocate} inputMode="decimal" {...bind('amount')} />
                            {checked && <span className="text-red-700">{errors.amount}</span>}
                        </label>
                        <label>Payment method
                            <select {...bind('method')} disabled={allocate}>
                                <option value="">Choose method</option>
                                {methods.map(method => <option key={method}>{method}</option>)}
                            </select>
                            {checked && <span className="text-red-700">{errors.method}</span>}
                        </label>
                        <label>External reference (optional)<input disabled={allocate} maxLength={150} {...bind('externalReference')} /></label>
                        <label className="sm:col-span-2">Notes (optional)<textarea disabled={allocate} maxLength={2000} {...bind('notes')} /></label>
                        {original && !allocate && <label className="sm:col-span-2">Reason for change
                            <textarea required maxLength={500} {...bind('reason')} />
                            {checked && <span className="text-red-700">{errors.reason}</span>}
                        </label>}
                    </section>
                    {draft.vendor && !options && <PaymentState result={result} />}
                    {options && <Allocations options={options} entries={draft.entries} calculation={calculation}
                        onChange={entries => change({ entries })} confirmed={draft.confirmUnallocated}
                        confirm={confirmUnallocated => change({ confirmUnallocated })} />}
                    {checked && <p role="alert" className="text-red-700">{errors.branch || errors.text || errors.allocations}</p>}
                </>}
                {failure && <p role="alert" className="text-red-700">{failure}</p>}
                <div className="flex flex-wrap items-center justify-end gap-4">
                    <BackLink fallback={original ? '..' : directoryPath('vendor-payments')}>Cancel</BackLink>
                    {review && <button type="button" disabled={saving} onClick={() => setReview(null)}>Edit payment</button>}
                    <button type="submit" disabled={saving || !ready}
                        className="rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50">
                        {saving ? 'Saving…' : review ? (original ? 'Confirm ' + title : 'Submit Payment') : 'Review Payment'}
                    </button>
                </div>
                {blocker.state === 'blocked' && (
                    <PlanDialog title={saving ? 'Recording payment' : 'Discard unsaved payment?'} onCancel={blocker.reset}>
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
