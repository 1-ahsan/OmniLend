import { useState } from 'react';
import { Link } from 'react-router-dom';
import { canOpen } from '../../auth/utils/portalAccess.js';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { useDirectoryState, useRestoreScroll } from '../../../shared/hooks/useDirectoryState.js';
import { homePath, validReference } from '../../../shared/utils/navigation.js';
import { hasPermission, sessionRevision } from '../../auth/utils/authSession.js';
import PersonSearch from '../components/PersonSearch.jsx';
import { searchPersons, lookupPerson } from '../services/personService.js';
import usePersons from '../utils/usePersons.js';

async function exact({ response }) {
    const { person, error } = await response;
    if (error) throw error;
    return person ? [person] : [];
}

function Results({ input, lookup, change }) {
    const { loading, error, data } = usePersons(lookup ? exact : searchPersons, input);
    useRestoreScroll(!loading);
    const page = input.page;
    return <>
        {loading ? <p role="status">Loading persons…</p> : error ? <p role="alert" className="text-red-700">{error}</p>
            : !data.length ? <p role="status">{lookup ? 'No registered person found.' : 'No results on this page.'}</p>
                : <div className="overflow-x-auto rounded-md border border-gray-200 bg-white">
                    <table className="w-full text-left">
                        <thead className="bg-gray-50 text-gray-600"><tr>
                            <th className="p-3">Name</th><th>Phone</th><th>CNIC</th>
                        </tr></thead>
                        <tbody>{data.map(row => <tr key={row.id} className="border-t border-gray-200">
                            <td className="p-3"><RecordLink className="text-blue-700"
                                to={hasPermission('person:view') && validReference(row.id) ? homePath() + '/persons/' + row.id : null}>
                                {row.name}
                            </RecordLink></td>
                            <td className="pr-3">***{row.phone.slice(-4)}</td><td className="pr-3">*****-*******-*</td>
                        </tr>)}</tbody>
                    </table>
                </div>}
        {!lookup && <div className="flex items-center gap-4">
            <button className="text-blue-700 disabled:text-gray-400" disabled={loading || page === 1}
                onClick={() => change({ ...input, page: page - 1 })}>Previous</button>
            <span>Page {page}</span>
            <button className="text-blue-700 disabled:text-gray-400" disabled={data?.length !== 20 || page >= 999999}
                onClick={() => change({ ...input, page: page + 1 })}>Next</button>
        </div>}
    </>;
}

function Directory({ relationship, title }) {
    const [saved, change] = useDirectoryState('persons', { name: '', page: 1, relationship });
    const filters = saved.relationship && !hasPermission(saved.relationship + ':view')
        ? { name: saved.name, page: 1, relationship: '' } : saved;
    const [lookup, setLookup] = useState(hasPermission('person:search') ? null : {});
    return <div className="space-y-5 text-sm">
        <h1 className="text-xl font-semibold text-gray-800">{title}</h1>
        {relationship && canOpen('sale-drafts/new') && <div className="space-y-2">
            <Link className="inline-block rounded bg-blue-700 px-4 py-2 font-medium text-white" to={homePath() + '/sale-drafts/new'}>
                {relationship === 'customer' ? 'Add Customer' : 'Add Guarantor'}
            </Link>
            <p>Add the {relationship === 'customer' ? 'buyer' : 'guarantor'} in a sale draft. Registration completes when a manager approves the sale.</p>
        </div>}
        <PersonSearch relationship={relationship} filters={filters} onSearch={change} lookup={!!lookup} onLookup={value => {
            if (value === null) setLookup(null);
            else if (value === undefined) setLookup({});
            else setLookup({ response: lookupPerson(value).then(person => ({ person }), error => ({ error })) });
        }} />
        {(!lookup || lookup.response) && <Results key={String(!!lookup)} input={lookup || filters}
            lookup={!!lookup} change={change} />}
    </div>;
}

export default function PersonsPage({ relationship = '' }) {
    const title = { customer: 'Customers', guarantor: 'Guarantors' }[relationship] || 'Persons';
    const access = ['person:search', 'person:lookup', 'customer:view', 'guarantor:view'].map(hasPermission);
    return <AppLayout title={title}>
        <Directory title={title} relationship={relationship} key={[sessionRevision(), relationship, ...access].join('-')} />
    </AppLayout>;
}
