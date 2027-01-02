import { useState } from 'react';
import usePurchaseData from '../purchase/hooks/usePurchaseData.js';

export const field = 'rounded-md border border-gray-300 bg-white px-3 py-2';
export const primary = 'rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50';

export function Pager({ page, setPage, more }) {
    if (page === 1 && !more) return null;
    return <div className="flex items-center gap-3">
        <button type="button" className={field} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        Page {page}
        <button type="button" className={field} disabled={!more} onClick={() => setPage(page + 1)}>Next</button>
    </div>;
}

export function Read({ result, children }) {
    if (result.loading) return <p role="status">Loading…</p>;
    if (result.error) return <p role="alert">Records unavailable. <button type="button" className="text-blue-700"
        onClick={result.retry}>Retry</button></p>;
    return children(result.data);
}

export default function Picker({ load, label, selected, choose, exclude, empty = 'Choose' }) {
    const [page, setPage] = useState(1);
    const result = usePurchaseData(load, page);
    return <div className="space-y-2">
        <p>{label}{selected && ' · ' + selected.name}</p>
        <Read result={result}>{({ rows, more }) => <>
            <select aria-label={label} className={field} value={selected?.id ?? ''}
                onChange={event => choose(rows.find(row => row.id === event.target.value) ?? null)}>
                <option value="">{empty}</option>
                {selected && !rows.some(row => row.id === selected.id) && <option value={selected.id}>{selected.name}</option>}
                {rows.map(row => <option key={row.id} disabled={row.id === exclude} value={row.id}>{row.name} · {row.id.slice(-8)}</option>)}
            </select>
            {!rows.length && <p>No entries on this page.</p>}
            <Pager page={page} setPage={setPage} more={more} />
        </>}</Read>
    </div>;
}
