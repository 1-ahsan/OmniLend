import { useState } from 'react';
import StockTable from './StockTable.jsx';

export default function StockUnits({ units, branches, selection }) {
    const [query, setQuery] = useState('');
    const rows = units?.filter(unit => [unit.serial, unit.imei, unit.identifier]
        .some(value => String(value ?? '').toLowerCase().includes(query.trim().toLowerCase())));
    return (
        <section className="space-y-3">
            <h2 className="font-semibold">Individual units</h2>
            {!units ? <p>Unit information is unavailable.</p> : !units.length ? <p>No units recorded.</p> : <>
                <input type="search" aria-label="Search identifiers" placeholder="Serial number, IMEI or identifier"
                    className="w-full max-w-md rounded-md border border-gray-300 bg-white px-3 py-2"
                    value={query} onChange={event => setQuery(event.target.value)} />
                {!rows.length ? <p>No matching units.</p> : <StockTable rows={rows} columns={[
                    ...(selection ? [[selection.label || 'Return', row => (
                        <input type="checkbox" aria-label={`${selection.label || 'Return'} ${row.serial || row.imei || row.identifier}`}
                            checked={selection.ids.includes(row.id)}
                            onChange={event => selection.toggle(row.id, event.target.checked)} />
                    )]] : []),
                    ['Serial number', row => row.serial],
                    ['IMEI', row => row.imei],
                    ['Other identifier', row => row.identifier],
                    ['Branch', row => branches.get(row.branchId).name],
                    ['Availability', row => row.status],
                    ['Condition', row => row.condition],
                    ['Purchase reference', row => row.purchaseReference],
                ]} />}
            </>}
        </section>
    );
}
