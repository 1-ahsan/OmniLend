import { useRef, useState } from 'react';
import PlanDialog from './PlanDialog.jsx';
import installmentPlanService from '../services/installmentPlanService.js';

export default function PlanReviewDialog({ plan, action, onCancel, onComplete }) {
    const rejecting = action === 'reject';
    const label = rejecting ? 'Reject' : 'Approve';
    const [reason, setReason] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const submitting = useRef(false);

    function cancel() {
        if (!submitting.current) onCancel();
    }

    async function submit(event) {
        event.preventDefault();
        if (submitting.current) return;
        const rejectionReason = reason.trim();
        if (rejecting && !rejectionReason) {
            setError('Enter a rejection reason.');
            return;
        }

        submitting.current = true;
        setBusy(true);
        setError('');
        try {
            if (rejecting) {
                await installmentPlanService.rejectPlan(plan.id, { rejectionReason });
            } else {
                await installmentPlanService.approvePlan(plan.id);
            }
        } catch (error) {
            if (error.status === 409 || error.status === 404) {
                onComplete(error.message || 'This plan is no longer available for review.');
                return;
            }
            setError(error.message || 'Unable to process the plan.');
            submitting.current = false;
            setBusy(false);
            return;
        }
        onComplete();
    }

    return (
        <PlanDialog title={`${label} Installment Plan`} onCancel={cancel}>
            <form onSubmit={submit}>
                <fieldset disabled={busy} className="space-y-4 text-sm text-gray-700">
                    <p className="wrap-anywhere">{label} <strong>“{plan.name}”</strong>?</p>
                    {rejecting && (
                        <label className="block">
                            Rejection reason
                            <textarea
                                required
                                rows={4}
                                value={reason}
                                onChange={event => {
                                    setReason(event.target.value);
                                    setError('');
                                }}
                                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2"
                            />
                        </label>
                    )}
                    {error && <p role="alert" className="text-red-600">{error}</p>}
                    <div className="flex justify-end gap-3">
                        <button type="button" onClick={cancel} className="rounded-md border border-gray-300 px-4 py-2">
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className={`rounded-md px-4 py-2 text-white disabled:opacity-50 ${rejecting
                                ? 'bg-red-600 hover:bg-red-700'
                                : 'bg-green-600 hover:bg-green-700'}`}
                        >
                            {busy ? 'Saving...' : label}
                        </button>
                    </div>
                </fieldset>
            </form>
        </PlanDialog>
    );
}
