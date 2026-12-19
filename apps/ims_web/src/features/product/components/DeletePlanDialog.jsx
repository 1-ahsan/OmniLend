import { useRef, useState } from 'react';
import PlanDialog from './PlanDialog.jsx';

export default function DeletePlanDialog({ planName, onConfirm, onCancel }) {
    const submitting = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    function cancel() {
        if (!submitting.current) onCancel();
    }

    async function confirmDelete() {
        if (submitting.current) return;
        submitting.current = true;
        setBusy(true);
        setError('');
        try {
            await onConfirm();
        } catch (error) {
            setError(error.message || 'Unable to delete the installment plan.');
            submitting.current = false;
            setBusy(false);
        }
    }

    return (
        <PlanDialog title="Delete Installment Plan" onCancel={cancel}>
            <p className="text-sm text-gray-700 wrap-anywhere">
                Delete <strong>“{planName}”</strong>? This action is permanent and cannot be undone.
            </p>
            {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
            <div className="mt-5 flex justify-end gap-3 text-sm">
                <button
                    type="button"
                    disabled={busy}
                    onClick={cancel}
                    className="rounded-md border border-gray-300 px-4 py-2 disabled:opacity-50"
                >
                    Cancel
                </button>
                <button
                    type="button"
                    disabled={busy}
                    onClick={confirmDelete}
                    className="rounded-md bg-red-600 text-white px-4 py-2 hover:bg-red-700 disabled:opacity-50"
                >
                    {busy ? 'Deleting...' : 'Delete'}
                </button>
            </div>
        </PlanDialog>
    );
}
