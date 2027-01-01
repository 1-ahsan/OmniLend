import ParticipantCorrection from '../components/ParticipantCorrection.jsx';
import { pendingCreate, reconcileCreate, recoveryTime } from '../utils/createRecovery.js';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useBeforeUnload, useBlocker, useLocation, useNavigate, useParams } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { useReturnTarget } from '../../../shared/hooks/useDirectoryState.js';
import { directoryPath, homePath } from '../../../shared/utils/navigation.js';
import { sessionRevision, subscribeSession } from '../../auth/utils/authSession.js';
import { canOpen } from '../../auth/utils/portalAccess.js';
import PlanDialog from '../../product/components/PlanDialog.jsx';
import ParticipantForm from '../components/ParticipantForm.jsx';
import { loadEditor, saveDraft } from '../services/saleDraftService.js';
import { assign, draftBody, mustReload, saveError } from '../utils/participants.js';

const label = index => index === 0 ? 'Buyer' : 'Guarantor ' + index;

function Editor({ draft, back, reload }) {
    const [people, setPeople] = useState(() => draft ? [draft.buyer, ...draft.guarantors] : [null]);
    const [editing, edit] = useState(null);
    const [dirty, mark] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [conflict, setConflict] = useState(false);
    const [confirm, ask] = useState(null);
    const [recovery, setRecovery] = useState(() => draft ? null : pendingCreate());
    useEffect(() => {
        if (draft) return;
        const check = () => setRecovery(pendingCreate());
        window.addEventListener('storage', check);
        return () => window.removeEventListener('storage', check);
    }, [draft]);
    const pending = useRef(false);
    const active = useRef(true);
    const saved = useRef(false);
    const retry = useRef(null);
    const [retryMarker, setRetryMarker] = useState(null);
    const navigate = useNavigate();
    const location = useLocation();
    const [complete, setComplete] = useState(false);
    const unsaved = dirty || !!editing;
    const blocker = useBlocker(() => unsaved && !saved.current && active.current);
    useBeforeUnload(useCallback(event => {
        if (unsaved && !saved.current && active.current) {
            event.preventDefault();
            event.returnValue = '';
        }
    }, [unsaved]));
    useLayoutEffect(() => {
        active.current = true;
        return () => {
            active.current = false;
            retry.current = null;
        };
    }, []);

    function change(next) {
        setPeople(next);
        mark(true);
        edit(null);
        setError('');
    }

    function remove(index) {
        const next = [...people];
        if (index === 0) next[0] = null;
        else next.splice(index, 1);
        change(next);
    }

    async function save() {
        if (pending.current || editing || conflict || saved.current) return;
        pending.current = true;
        setBusy(true);
        setError('');
        try {
            const id = await saveDraft(draft?.id, draftBody(people, draft?.version), retry, active);
            if (!active.current) return;
            saved.current = true;
            retry.current = null;
            if (!canOpen('sale-drafts/:id')) {
                setPeople([null]);
                setComplete(true);
                return;
            }
            const origin = draft ? back.state?.origin : location.state?.origin;
            navigate(homePath() + '/sale-drafts/' + id, { replace: true, state: { origin, savedDraft: true } });
        } catch (failure) {
            if (!active.current) return;
            if (!draft) {
                setRetryMarker(retry.current?.marker ?? null);
                setRecovery(pendingCreate());
            }
            setError(saveError(failure));
            if (draft && mustReload(failure)) setConflict(true);
        } finally {
            pending.current = false;
            if (active.current) setBusy(false);
        }
    }

    if (complete) return <>
        <p role="status">Draft saved.</p>
        <Link {...back} replace>Back</Link>
        <button className="ml-4 text-blue-700" onClick={reload}>New draft</button>
    </>;

    return <>
        {recovery?.unavailable ? <p role="alert">Storage or Web Locks unavailable. Use a supported browser in a secure context.</p> :
            recovery && !busy && <section className="space-y-2 rounded-md border border-amber-300 p-3" role="alert">
                <h2 className="font-semibold">Verify draft creation · {recoveryTime(recovery.time)}</h2>
                <p>It may already have been saved. Check branch records with a manager.
                    Matching participants alone cannot confirm the outcome. If unsure, do not resubmit.</p>
                {canOpen('sale-drafts') && <Link className="block text-blue-700" to={directoryPath('sale-drafts')}>
                    Review branch drafts
                </Link>}
                {retryMarker === recovery.key && <p>Only retry unchanged details if the draft has not been discarded.</p>}
                <button className="text-blue-700" onClick={() => ask({
                    title: 'I verified the outcome. Clear this attempt and any unsaved entries?',
                    run: async () => {
                        setBusy(true);
                        try {
                            await reconcileCreate(recovery);
                            if (active.current) reload();
                        } catch (failure) {
                            if (active.current) {
                                setRecovery(pendingCreate());
                                setError(failure.message);
                            }
                        } finally {
                            if (active.current) setBusy(false);
                        }
                    },
                })}>Confirm manual reconciliation</button>
            </section>}
        {draft && <p>{draft.number} · Version {draft.version}</p>}
        {editing ? <ParticipantForm label={label(editing.index)} initial={editing.initial}
            apply={person => change(assign(people, editing.index, person))}
            cancel={() => ask({ title: 'Discard participant changes?', run: () => edit(null) })} /> :
            <fieldset disabled={busy || conflict} className="space-y-4">
                {people.map((person, index) => <section key={index} className="space-y-2 rounded-md border border-gray-200 bg-white p-4">
                    <h2 className="font-semibold">{label(index)}</h2>
                    {person ? <>
                        <ParticipantCorrection person={person} />
                        <p>{person.kind === 'existing' ? 'Existing Person' : 'Provisional'} · ***{person.phone.slice(-4)}</p>
                        <div className="flex gap-4 text-blue-700">
                            {person.kind === 'provisional' && <button onClick={() => edit({ index, initial: person })}>Edit profile</button>}
                            <button onClick={() => edit({ index })}>Replace</button>
                            <button className="text-red-700" onClick={() => ask({
                                title: 'Remove ' + label(index) + '?', run: () => remove(index),
                            })}>Remove</button>
                        </div>
                    </> : <button className="text-blue-700" onClick={() => edit({ index })}>Add buyer</button>}
                </section>)}
                <button className="text-blue-700" onClick={() => edit({ index: people.length })}>Add guarantor</button>
                <p>A buyer is required for approval. Saving replaces the full participant list.</p>
                <div className="flex items-center gap-4">
                    <button disabled={(draft && !dirty) || conflict
                        || !!recovery && (recovery.unavailable || recovery.key !== retryMarker)} onClick={save}
                        className="rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50">
                        {busy ? 'Saving…' : 'Save draft'}
                    </button>
                    {!busy && <Link {...back} replace>Cancel</Link>}
                </div>
            </fieldset>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {conflict && <p>Review the latest draft before saving again. Your changes have not been applied.</p>}
        {conflict && <button className="text-blue-700" onClick={() => ask({
            title: 'Discard local changes and load the latest draft?', run: reload,
        })}>Reload draft</button>}
        {blocker.state === 'blocked' ? <PlanDialog title={busy ? 'Saving draft…' : 'Leave without saving?'} onCancel={blocker.reset}>
            <div className="flex justify-end gap-4">
                <button onClick={blocker.reset}>Stay</button>
                {!busy && <button className="text-red-700" onClick={blocker.proceed}>Leave</button>}
            </div>
        </PlanDialog> : confirm && <PlanDialog title={confirm.title} onCancel={() => ask(null)}>
            <div className="flex justify-end gap-4">
                <button onClick={() => ask(null)}>Cancel</button>
                <button className="text-red-700" onClick={() => { ask(null); confirm.run(); }}>Confirm</button>
            </div>
        </PlanDialog>}
    </>;
}

function Workspace({ id }) {
    const [draft, setDraft] = useState(null);
    const [error, setError] = useState('');
    const [closed, close] = useState(false);
    const [revision, reset] = useState(0);
    const back = useReturnTarget(directoryPath('sale-drafts'));
    useLayoutEffect(() => {
        function clear() {
            close(true);
            setDraft(null);
        }
        const revisionAtOpen = sessionRevision();
        const unsubscribe = subscribeSession(() => {
            if (sessionRevision() !== revisionAtOpen || !canOpen(id ? 'sale-drafts/:id/edit' : 'sale-drafts/new')) clear();
        });
        window.addEventListener('pagehide', clear);
        return () => {
            unsubscribe();
            window.removeEventListener('pagehide', clear);
        };
    }, [id]);
    useEffect(() => {
        if (!id || closed) return;
        let current = true;
        Promise.resolve().then(() => current && loadEditor(id)).then(value => {
            if (current) setDraft(value);
        }, failure => {
            if (current) setError(failure.message);
        });
        return () => { current = false; };
    }, [id, revision, closed]);

    function reload() {
        setDraft(null);
        setError('');
        close(false);
        reset(value => value + 1);
    }

    if (closed || error) return <>
        <p role="alert">{error || 'Editor cleared. Reopen to continue.'}</p>
        <button className="mr-4 text-blue-700" onClick={reload}>Reopen</button>
        <Link {...back} replace>Back</Link>
    </>;
    if (id && !draft) return <p role="status">Loading draft…</p>;
    return <Editor key={revision} draft={draft} back={back} reload={reload} />;
}

export default function SaleDraftEditorPage() {
    const { id } = useParams();
    const location = useLocation();
    const title = id ? 'Edit sale draft' : 'New sale draft';
    return <AppLayout title={title}>
        <div className="max-w-3xl space-y-4 text-sm">
            <h1 className="text-xl font-semibold">{title}</h1>
            <Workspace key={[sessionRevision(), location.key, id].join('-')} id={id} />
        </div>
    </AppLayout>;
}
