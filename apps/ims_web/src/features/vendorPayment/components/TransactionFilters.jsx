import { useState } from 'react';

const field = 'min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2';

export default function TransactionFilters({ rows, ledger = false, returns = false, children }) {
    const [filters, setFilters] = useState({});
    const bind = key => ({
        value: filters[key] ?? '',
        onChange: event => setFilters({ ...filters, [key]: event.target.value }),
    });
    const choices = key => [...new Set(rows.map(row => row[key]).filter(Boolean))].map(value => [value, value]);
    const vendors = new Map(rows.map(row => [String(row.vendor?.id), row.vendor?.name]));
    const selectors = ledger ? [['type', 'Transaction type', choices('type')]] : [
        ['vendor', 'Vendor', [...vendors]], returns ? ['branch', 'Branch', choices('branch')] : ['method', 'Method', choices('method')], ['status', 'Status', choices('status')],
    ];
    const { search, from, to } = filters;
    const visible = rows.filter(row =>
        (!search || [row.reference, returns ? row.purchaseReference : row.externalReference, row.vendor?.name].some(value =>
            value?.toLowerCase().includes(search.trim().toLowerCase()))) &&
        (!from || row.date >= from) && (!to || row.date <= to) &&
        selectors.every(([key]) => !filters[key] || filters[key] === (key === 'vendor' ? String(row.vendor.id) : row[key]))
    );
    if (!rows.length) return <p>No transactions available.</p>;
    return (
        <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {!ledger && <input aria-label={returns ? 'Search returns' : 'Search payments'} type="search" className={field} placeholder={returns ? 'Vendor, return or purchase reference' : 'Vendor or reference'} {...bind('search')} />}
                {selectors.map(([key, label, options]) => (
                    <select key={key} aria-label={label} className={field} {...bind(key)}>
                        <option value="">{label} · All</option>
                        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                    </select>
                ))}
                <label className={field}>From <input type="date" max={to} {...bind('from')} /></label>
                <label className={field}>To <input type="date" min={from} {...bind('to')} /></label>
            </div>
            {visible.length ? children(visible) : <p>No matching transactions.</p>}
        </>
    );
}
