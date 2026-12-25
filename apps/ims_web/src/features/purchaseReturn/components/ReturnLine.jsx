import { productLabel } from '../../purchase/utils/productLabel.js';
import { money, minorUnits } from '../../purchase/utils/amounts.js';
import FinancialFields from '../../vendorPayment/components/FinancialFields.jsx';
import { displayAmount } from '../../vendorPayment/utils/allocations.js';

export default function ReturnLine({ line, selected, change }) {
    const ids = line.units.filter(unit => unit.id).map(unit => unit.id);
    const count = ids.filter(id => selected.has(id)).length;
    return (
        <section className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
            <div className="flex flex-wrap justify-between gap-3">
                <h3 className="font-semibold">{productLabel(line.product)}</h3>
                {!!ids.length && <button type="button" className="text-blue-700"
                    onClick={() => change(ids, count !== ids.length)}>
                    {count === ids.length ? 'Clear selection' : 'Return full eligible quantity'}
                </button>}
            </div>
            <FinancialFields values={{
                Purchased: line.quantity, Eligible: line.returnable, Selected: count,
                'Unit cost': displayAmount(line.cost), 'Estimated value': money(BigInt(count) * minorUnits(line.cost)),
            }} />
            {line.units.map(unit => (
                <label key={unit.serialNumber} className="flex items-center gap-2">
                    <input type="checkbox" disabled={!unit.id} checked={selected.has(unit.id)}
                        onChange={event => change([unit.id], event.target.checked)} />
                    <span>{[unit.serialNumber, ...unit.imeis].join(' · ')} · {unit.id ? 'Eligible' : 'Not eligible'}</span>
                </label>
            ))}
        </section>
    );
}
