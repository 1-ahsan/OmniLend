import { useRef, useState } from 'react';
import PlanDialog from '../../product/components/PlanDialog.jsx';
import { discardDraft } from '../services/saleDraftService.js';

export default function DiscardDialog({ draft, close, refresh }) {
    const key = useRef(null);
    const pending = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    async function confirm() {
        if (pending.current) return;
        pending.current = true;
        setBusy(true);
        setError('');
        try {
            key.current ??= crypto.randomUUID();
            await discardDraft(draft, key.current);
            refresh('Draft ' + draft.number + ' is no longer available.', false);
        } catch (failure) {
            if ([403, 404, 409].includes(failure.status)) refresh(failure.message, true);
            else setError(failure.message);
        } finally {
            pending.current = false;
            setBusy(false);
        }
    }

    return <PlanDialog title="Discard sale draft" onCancel={() => { if (!pending.current) close(); }}>
        <div className="space-y-4 text-sm">
            <p>Discard {draft.number} (version {draft.version}) and its provisional profiles? This cannot be undone.</p>
            {error && <p role="alert" className="text-red-700">{error}</p>}
            <div className="flex justify-end gap-3">
                <button disabled={busy} onClick={close}>Cancel</button>
                <button disabled={busy} className="rounded-md bg-red-700 px-3 py-2 text-white" onClick={confirm}>
                    {busy ? 'Discarding…' : 'Discard draft'}
                </button>
            </div>
        </div>
    </PlanDialog>;
}
