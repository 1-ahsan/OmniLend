import { hasPermission } from '../../auth/utils/authSession.js';
import { fields } from '../../vendor/validation/vendor.js';
import { blankUnit } from '../validation/purchase.js';
import { productLabel } from '../utils/productLabel.js';
import VendorPicker from '../../vendor/components/VendorPicker.jsx';
import useProducts from '../../product/hooks/useProducts.js';
import ProductSearch from '../../product/components/ProductSearch.jsx';
import { lineTotal, money } from '../utils/amounts.js';
import { Summary } from './PurchaseInfo.jsx';

const field = 'mt-1 block w-full min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2 disabled:bg-gray-100';

export default function PurchaseFields({ draft, change, add, errors, manager }) {
    const products = useProducts(true);
    const data = products.rows;
    const { lines, correction } = draft;
    function units(line, values) {
        update(line, { units: values, quantity: String(values.length) });
    }
    function update(line, changes) {
        change({ lines: lines.map(item => item.key === line.key ? { ...item, ...changes } : item) });
    }
    return (
        <>
            <section className="grid gap-4 rounded-lg border border-gray-200 bg-white p-5 sm:grid-cols-2">
                {correction ? <p>Vendor · {draft.vendor.name}</p> : <>
                    {manager && hasPermission('vendor:create') && !draft.id && <label className="sm:col-span-2">
                        <input type="checkbox" checked={!!draft.inline} onChange={event => {
                            const inline = event.target.checked;
                            change({ inline, vendor: inline ? Object.fromEntries(fields.map(f => [f.key, ''])) : null });
                        }} /> Register a new vendor with this purchase
                    </label>}
                    {draft.inline && hasPermission('vendor:create') ? fields.map(({ key, label, type, required }) => (
                        <label key={key}>{label}{required ? ' *' : ' (optional)'}
                            <input type={type} className={field} value={draft.vendor[key]}
                                onChange={event => change({ vendor: { ...draft.vendor, [key]: event.target.value } })} />
                            {errors[key] && <span className="text-red-700">{errors[key]}</span>}
                        </label>
                    )) : <VendorPicker value={draft.inline ? null : draft.vendor} change={vendor => change({ vendor, inline: false })} />}
                </>}
                <div>Receiving branch<p className="mt-2 font-medium">{draft.branch || 'No branch assigned'}</p></div>
                <label>Purchase date<input type="date" required className={field} value={draft.date}
                    onChange={event => change({ date: event.target.value })} /></label>
                {draft.id && <label>Reason for change<input className={field} required maxLength={500} value={draft.reason}
                    onChange={event => change({ reason: event.target.value })} /></label>}
                <label className="sm:col-span-2">Purchase notes<textarea maxLength={2000} className={field} value={draft.notes}
                    onChange={event => change({ notes: event.target.value })} /></label>
            </section>
            <div className="flex items-center justify-between">
                <h2 className="font-semibold">Products</h2>
                {!correction && <button type="button" className="rounded-md border border-gray-300 bg-white px-3 py-2" onClick={add}>Add Product</button>}
            </div>
            {!correction && <ProductSearch products={products} />}
            {lines.map((line, index) => (
                <fieldset key={line.key} className="grid min-w-0 grid-cols-2 gap-3 rounded-lg border border-gray-200 bg-white p-4 xl:grid-cols-6">
                    <legend className="sr-only">Item {index + 1}</legend>
                    <label className="col-span-2 min-w-0">Product
                        {correction ? <p>{productLabel(line.product)}</p> : <select className={field} value={line.product?.id ?? ''} onChange={event =>
                            update(line, { product: data.find(product => String(product.id) === event.target.value) })}>
                            <option value="">Select product</option>
                            {line.product && !data.some(item => item.id === line.product.id) &&
                                <option disabled value={line.product.id}>{productLabel(line.product)}</option>}
                            {data.map(product => (
                                <option key={product.id} value={product.id}
                                    disabled={lines.some(item => item !== line && item.product?.id === product.id)}>
                                    {productLabel(product)}
                                </option>
                            ))}
                        </select>}
                    </label>
                    <p>Quantity · {line.quantity}</p>
                    <label>Unit cost<input className={field} inputMode="decimal" value={line.cost}
                        onChange={event => update(line, { cost: event.target.value.trim() })} /></label>
                    <div>Line total<p className="mt-3 font-medium">{money(lineTotal(line))}</p></div>
                    {!correction && <>
                        <button type="button" className="text-red-700" onClick={() =>
                            change({ lines: lines.filter(item => item !== line) })}>Remove item</button>
                        {line.units.map((unit, i) => {
                            const bind = key => ({
                                value: unit[key],
                                onChange: event => units(line, line.units.map((value, j) =>
                                    i === j ? { ...value, [key]: event.target.value } : value)),
                            });
                            return (
                                <div key={i} className="col-span-full grid gap-3 sm:grid-cols-3">
                                    <label>Unit {i + 1} serial number *<input className={field} required {...bind('serialNumber')} /></label>
                                    <label>IMEIs (optional, comma separated)<input className={field} {...bind('imeis')} /></label>
                                    {line.units.length > 1 && <button type="button" className="text-red-700"
                                        onClick={() => units(line, line.units.filter((_, j) => j !== i))}>Remove unit</button>}
                                    {errors[line.key + '-' + i] && <p className="col-span-full text-red-700">{errors[line.key + '-' + i]}</p>}
                                </div>
                            );
                        })}
                        <button className="text-blue-700" type="button" onClick={() => units(line, [...line.units, blankUnit()])}>Add unit</button>
                    </>}
                    {['product', 'quantity', 'cost'].map(key => errors[line.key + key] &&
                        <p key={key} className="col-span-full text-red-700">{errors[line.key + key]}</p>)}
                </fieldset>
            ))}
            <Summary lines={lines} />
        </>
    );
}
