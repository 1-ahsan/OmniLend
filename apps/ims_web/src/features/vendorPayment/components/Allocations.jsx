import { money } from '../../purchase/utils/amounts.js';
import { displayAmount } from '../utils/allocations.js';
import FinancialFields from './FinancialFields.jsx';

export default function Allocations({ options, entries, onChange, calculation, confirmed, confirm }) {
    const { allocated, remaining, errors } = calculation;
    function update(id, value) {
        const next = new Map(entries);
        if (value) next.set(id, value);
        else next.delete(id);
        onChange(next);
    }
    return (
        <section className="space-y-3">
            <h2 className="font-semibold">Purchase allocations</h2>
            {!options.purchases.length && <p>No eligible outstanding purchases.</p>}
            {options.purchases.map(row => {
                const id = String(row.id);
                return (
                    <div key={id} className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
                        <h3 className="font-medium">{row.reference}</h3>
                        <FinancialFields values={{
                            Date: row.purchaseDate, 'Allocation limit': displayAmount(row.limit),
                            ...(row.prior && { 'Previous amount': displayAmount(row.prior) }),
                            Outstanding: displayAmount(row.outstanding),
                        }} />
                        <div className="flex flex-wrap items-center gap-3">
                            <label>Allocate
                                <input inputMode="decimal" aria-label={`Allocate ${row.reference}`} value={entries.get(id) ?? ''}
                                    className="ml-2 w-32 rounded-md border border-gray-300 px-3 py-2"
                                    onChange={event => update(id, event.target.value.trim())} />
                            </label>
                            <button type="button" disabled={row.limit === '0.00'} className="text-blue-700 disabled:opacity-50" onClick={() => update(id, row.limit)}>Allocate maximum</button>
                            {entries.has(id) && <button type="button" className="text-red-700" onClick={() => update(id, '')}>Remove allocation</button>}
                        </div>
                        {errors.has(id) && <p role="alert" className="text-red-700">{errors.get(id)}</p>}
                    </div>
                );
            })}
            <FinancialFields values={{
                Allocated: money(allocated), Unallocated: remaining < 0n ? 'Over-allocated' : money(remaining),
            }} />
            {remaining < 0n && <p role="alert" className="text-red-700">Allocations exceed the payment amount.</p>}
            {remaining > 0n && (
                <label className="flex items-center gap-2">
                    <input type="checkbox" checked={confirmed} onChange={event => confirm(event.target.checked)} />
                    Leave {money(remaining)} as a vendor advance.
                </label>
            )}
        </section>
    );
}
