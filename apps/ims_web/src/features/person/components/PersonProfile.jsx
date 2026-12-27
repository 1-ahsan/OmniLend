import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { homePath, validReference } from '../../../shared/utils/navigation.js';
import { useLayoutEffect, useRef, useState } from 'react';
import { hasPermission, subscribeSession } from '../../auth/utils/authSession.js';
import { canReadHistory, getParticipations, canReadRelationships, canReveal, getRelationships, revealPerson } from '../services/personService.js';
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

function ParticipationList({ id }) {
    const { data, loading, error } = usePersons(getParticipations, id);
    if (loading) return <p role="status">Loading branch history…</p>;
    if (error) return <p role="alert">{error}</p>;
    if (!data.length) return <p>No approved participations in your branch.</p>;
    return <div className="overflow-x-auto">
        <table className="w-full text-left">
            <caption className="text-left">Approved guarantor participations in your branch</caption>
            <thead><tr><th className="py-2">Sale ID</th><th>Approved</th></tr></thead>
            <tbody>{data.map(row => <tr className="border-t border-gray-200" key={row.saleId}>
                <td className="py-2 pr-4">{row.saleId}</td>
                <td>{new Date(row.approvedAt).toLocaleString()}</td>
            </tr>)}</tbody>
        </table>
    </div>;
}

function BranchHistory({ id }) {
    const [visible, show] = useState(false);
    useLayoutEffect(() => {
        const hide = () => show(false);
        const unsubscribe = subscribeSession(hide);
        window.addEventListener('pagehide', hide);
        return () => {
            unsubscribe();
            window.removeEventListener('pagehide', hide);
        };
    }, []);
    return <>
        <button className="text-blue-700" aria-expanded={visible} onClick={() => show(!visible)}>
            {visible ? 'Hide branch history' : 'Show branch history'}
        </button>
        {visible && <ParticipationList id={id} />}
    </>;
}

function Relationships({ id }) {
    const { loading, data, error } = usePersons(getRelationships, id);
    if (loading) return <p role="status">Loading relationships…</p>;
    if (error) return <p role="alert" className="text-red-700">{error}</p>;
    return <section className="space-y-2">
        <h2 className="font-semibold">Relationships</h2>
        {data.customer ? <p>
            <RecordLink className="text-blue-700" to={validReference(data.customer.id)
                ? homePath() + '/customers/' + data.customer.id : null}>Customer profile</RecordLink>
            {' · Established '}{new Date(data.customer.establishedAt).toLocaleDateString()}
        </p> : <p>No customer relationship reported.</p>}
        {hasPermission('guarantor:view') && Object.hasOwn(data, 'guarantor') && (data.guarantor ? <>
            <p className="wrap-anywhere">Guarantor ID — {data.guarantor.id}</p>
            <p>Established {new Date(data.guarantor.establishedAt).toLocaleDateString()}</p>
            {canReadHistory() && <BranchHistory id={id} />}
        </> : <p>No guarantor relationship reported.</p>)}
    </section>;
}

export function MaskedPerson({ person }) {
    return <section className="space-y-2 rounded-md border border-gray-200 bg-white p-4">
        <h1 className="text-xl font-semibold text-gray-800">{person.name}</h1>
        <p>Phone — ***{person.phone.slice(-4)}</p>
        <p>CNIC — *****-*******-*</p>
    </section>;
}

export default function PersonProfile({ person }) {
    return <>
        <MaskedPerson person={person} />
        {canReveal() && <SensitiveDetails id={person.id} />}
        {canReadRelationships() && <Relationships key={String(hasPermission('guarantor:view'))} id={person.id} />}
    </>;
}
