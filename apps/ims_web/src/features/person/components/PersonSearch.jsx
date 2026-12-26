import { useState } from 'react';
import { hasPermission } from '../../auth/utils/authSession.js';
import { validName } from '../services/personService.js';

const field = 'min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2';

export default function PersonSearch({ relationship, filters, onSearch, onLookup, lookup }) {
    const [error, setError] = useState('');
    const search = hasPermission('person:search');
    function submit(event) {
        event.preventDefault();
        const input = event.currentTarget.elements.query;
        const value = input.value.trim();
        if (lookup) {
            input.value = '';
            onLookup(value);
        } else if (!validName(value)) {
            setError('Check the name. Use Persons for exact CNIC lookup.');
        } else {
            setError('');
            onSearch({ name: value, relationship: relationship || event.currentTarget.elements.relationship.value, page: 1 });
        }
    }
    return (
        <div className="space-y-3">
            {!relationship && search && hasPermission('person:lookup') && <div className="flex gap-4">
                <button aria-pressed={!lookup} className="aria-pressed:font-semibold" onClick={() => onLookup(null)}>Directory</button>
                <button aria-pressed={lookup} className="aria-pressed:font-semibold" onClick={() => onLookup(undefined)}>Exact CNIC lookup</button>
            </div>}
            <form method="post" key={String(lookup)} autoComplete="off" onSubmit={submit} className="flex flex-wrap gap-3">
                <input className={field + ' flex-1'} name="query" autoComplete="off" required={lookup}
                    aria-label={lookup ? 'CNIC' : 'Name prefix'} defaultValue={lookup ? '' : filters.name}
                    placeholder={lookup ? 'XXXXX-XXXXXXX-X' : 'Name starts with'} />
                {!relationship && !lookup && <select className={field} aria-label="Relationship" name="relationship" defaultValue={filters.relationship}>
                    <option value="">All relationships</option>
                    {hasPermission('customer:view') && <option value="customer">Customer</option>}
                    {hasPermission('guarantor:view') && <option value="guarantor">Guarantor</option>}
                </select>}
                <button className="rounded-md bg-blue-600 px-4 py-2 text-white">{lookup ? 'Look up' : 'Search'}</button>
            </form>
            {!lookup && error && <p role="alert" className="text-red-700">{error}</p>}
        </div>
    );
}
