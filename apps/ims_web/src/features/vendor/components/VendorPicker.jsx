import { useState } from 'react';
import useVendors from '../utils/useVendors.js';
import { VendorFeedback } from './VendorRecord.jsx';

const field = 'mt-1 block w-full min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2 disabled:bg-gray-100';

export default function VendorPicker({ value, change, settlement = false }) {
    const [query, setQuery] = useState('');
    const [page, setPage] = useState(1);
    const result = useVendors({
        query: query.trim(), page, enabled: !value,
        status: settlement ? 'all' : 'active',
    });
    if (value) return (
        <div>Vendor
            <p className="mt-2 font-medium">{value.name}</p>
            <button type="button" className="text-blue-700" onClick={() => change(null)}>Change vendor</button>
        </div>
    );
    return (
        <div className="space-y-2">
            <label className="block">Find vendor
                <input type="search" placeholder="Name, code or phone" className={field}
                    maxLength={100} value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} />
            </label>
            {result.rows ? (
                <select className={field} aria-label="Vendor" value=""
                    onChange={event => change(result.rows.find(row => String(row.id) === event.target.value))}>
                    <option value="">{result.rows.length ? 'Select vendor' : 'No vendors found'}</option>
                    {result.rows.map(row => (
                        <option key={row.id} value={row.id}>
                            {row.vendorCode} — {row.name} {row.phone}{row.isActive ? '' : ' (Inactive)'}
                        </option>
                    ))}
                </select>
            ) : <VendorFeedback {...result} />}
            {result.pagination?.totalPages > 1 && (
                <div className="flex items-center justify-between gap-2 text-xs">
                    <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                    <span>{page} / {result.pagination.totalPages}</span>
                    <button type="button" disabled={page >= result.pagination.totalPages}
                        onClick={() => setPage(page + 1)}>Next</button>
                </div>
            )}
        </div>
    );
}
