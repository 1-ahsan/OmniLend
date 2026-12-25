import { productLabel } from '../../purchase/utils/productLabel.js';

export default function TransferLine({ line, entry, change, error }) {
    return (
        <section className="min-w-0 space-y-3 rounded-lg border border-gray-200 bg-white p-4">
            <div className="flex flex-wrap justify-between gap-2">
                <h3 className="font-semibold">{productLabel(line.product)}</h3>
                <button type="button" className="text-red-700" onClick={() => change(null)}>Remove item</button>
            </div>
            <p>Available at source: {line.transferable} · Units selected on approval</p>
            <label className="block">Requested quantity
                <input className="ml-2 w-24 rounded-md border border-gray-300 px-3 py-2" inputMode="numeric"
                    value={entry.quantity} onChange={event => change({ ...entry, quantity: event.target.value.trim() })} />
            </label>
            {error && <p role="alert" className="text-red-700">{error}</p>}
        </section>
    );
}
