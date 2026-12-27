import { useLayoutEffect, useRef, useState } from 'react';
import { lookupPerson } from '../../person/services/personService.js';
import { fields } from '../../person/utils/correction.js';
import { profileValues } from '../utils/participants.js';

const input = 'mt-1 w-full rounded-md border border-gray-300 bg-white p-2';

export default function ParticipantForm({ label, initial, apply, cancel }) {
    const [person, setPerson] = useState(initial);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const pending = useRef(null);
    useLayoutEffect(() => () => { pending.current = null; }, []);

    async function submit(event) {
        event.preventDefault();
        if (pending.current) return;
        const form = new FormData(event.currentTarget);
        setError('');
        if (person) {
            try {
                apply(person.kind === 'existing' ? person : {
                    kind: 'provisional', ...profileValues({ ...Object.fromEntries(form), cnic: person.cnic }),
                });
            } catch (failure) {
                setError(failure.message);
            }
            return;
        }
        const token = {};
        pending.current = token;
        setBusy(true);
        try {
            const cnic = form.get('cnic').trim();
            const match = await lookupPerson(cnic);
            if (pending.current !== token) return;
            setPerson(match ? { kind: 'existing', id: match.id, name: match.name, phone: '***' + match.phone.slice(-4) }
                : { kind: 'provisional', cnic: cnic.replaceAll('-', '') });
        } catch (failure) {
            if (pending.current === token) setError(failure.message);
        } finally {
            if (pending.current === token) {
                pending.current = null;
                setBusy(false);
            }
        }
    }

    return <form method="post" autoComplete="off" onSubmit={submit}
        className="space-y-4 rounded-md border border-gray-200 bg-white p-4">
        <h2 className="font-semibold">{label}</h2>
        {!person ? <label className="block">CNIC
            <input className={input} name="cnic" required readOnly={busy} placeholder="XXXXX-XXXXXXX-X" />
        </label> : person.kind === 'existing' ? <p>Existing Person · {person.name} · {person.phone}</p> : <>
            <p>Provisional participant · CNIC {person.cnic}</p>
            <div className="grid gap-3 sm:grid-cols-2">
                {Object.entries(fields).map(([key, [title, limit]]) => {
                    const required = ['name', 'phone', 'address'].includes(key);
                    return <label key={key}>{title}{required && ' *'}
                        <input className={input} name={key} required={required} maxLength={limit}
                            defaultValue={person[key] ?? ''} />
                    </label>;
                })}
            </div>
        </>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex gap-4">
            <button disabled={busy} className="rounded-md bg-blue-600 px-4 py-2 text-white">
                {busy ? 'Looking up…' : person ? 'Use participant' : 'Look up CNIC'}
            </button>
            <button type="button" onClick={cancel}>Cancel</button>
        </div>
    </form>;
}
