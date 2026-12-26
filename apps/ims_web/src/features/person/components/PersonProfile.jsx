import { useLayoutEffect, useRef, useState } from 'react';
import { hasPermission } from '../../auth/utils/authSession.js';
import { canReadRelationships, canReveal, getRelationships, revealPerson } from '../services/personService.js';
import usePersons from '../utils/usePersons.js';

const fields = [
    ['cnic', 'CNIC'], ['phone', 'Phone'], ['alternatePhone', 'Alternate phone'],
    ['fatherName', 'Father’s name'], ['address', 'Address'], ['email', 'Email'],
    ['income', 'Income'], ['occupation', 'Occupation'], ['livingSituation', 'Living situation'],
    ['educationLevel', 'Education'], ['maritalStatus', 'Marital status'],
];

function SensitiveDetails({ id }) {
    const [result, setResult] = useState(null);
    const cancel = useRef(null);
    useLayoutEffect(() => {
        function hide() {
            cancel.current?.();
            setResult(null);
        }
        window.addEventListener('pagehide', hide);
        return () => {
            window.removeEventListener('pagehide', hide);
            cancel.current?.();
        };
    }, []);
    function toggle() {
        cancel.current?.();
        if (result) {
            setResult(null);
        } else if (canReveal()) {
            setResult({ loading: true });
            cancel.current = revealPerson(id, setResult);
        }
    }
    return <section className="space-y-3">
        <button className="text-blue-700" onClick={toggle} aria-expanded={!!result}>
            {result ? 'Hide sensitive details' : 'Reveal sensitive details'}
        </button>
        {result?.loading && <p role="status">Loading sensitive details…</p>}
        {result?.error && <p role="alert" className="text-red-700">{result.error}</p>}
        {result?.data && <dl className="grid gap-4 rounded-md border border-gray-200 bg-white p-4 sm:grid-cols-2">
            {fields.map(([key, label]) => <div key={key}>
                <dt className="text-gray-500">{label}</dt>
                <dd className="break-words">{result.data[key] ?? '—'}</dd>
            </div>)}
        </dl>}
    </section>;
}

function Relationships({ id }) {
    const { loading, data, error } = usePersons(getRelationships, id);
    if (loading) return <p role="status">Loading relationships…</p>;
    if (error) return <p role="alert" className="text-red-700">{error}</p>;
    return <section className="space-y-2">
        <h2 className="font-semibold">Relationships</h2>
        <p>Customer — {data.customer ? 'Linked' : 'No relationship reported'}</p>
        {hasPermission('guarantor:view') && Object.hasOwn(data, 'guarantor') &&
            <p>Guarantor — {data.guarantor ? 'Linked' : 'No relationship reported'}</p>}
    </section>;
}

export default function PersonProfile({ person }) {
    return <>
        <section className="space-y-2 rounded-md border border-gray-200 bg-white p-4">
            <h1 className="text-xl font-semibold text-gray-800">{person.name}</h1>
            <p>Phone — ***{person.phone.slice(-4)}</p>
            <p>CNIC — *****-*******-*</p>
        </section>
        {canReveal() && <SensitiveDetails id={person.id} />}
        {canReadRelationships() && <Relationships key={String(hasPermission('guarantor:view'))} id={person.id} />}
    </>;
}
