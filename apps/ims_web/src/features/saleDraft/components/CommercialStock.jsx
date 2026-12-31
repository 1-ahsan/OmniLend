import { useState } from 'react';
import ProductSearch from '../../product/components/ProductSearch.jsx';
import useProducts from '../../product/hooks/useProducts.js';
import { getSession, hasPermission } from '../../auth/utils/authSession.js';
import useInventory from '../../inventory/hooks/useInventory.js';
import { Pages } from '../../purchase/components/PurchaseList.jsx';
import { productLabel } from '../../purchase/utils/productLabel.js';
import { validReference } from '../../../shared/utils/navigation.js';

function ProductPicker({ add }) {
    const products = useProducts(true);
    return <>
        <ProductSearch products={products} />
        <select className="w-full rounded border p-2" aria-label="Add product" value="" onChange={e => {
            const product = products.rows.find(row => row.id === e.target.value);
            if (product) add({ productId: product.id, label: productLabel(product) });
        }}>
            <option value="">Add product without a specific unit</option>
            {products.rows.filter(row => validReference(row.id)).map(row =>
                <option key={row.id} value={row.id}>{productLabel(row)}</option>)}
        </select>
    </>;
}

export default function CommercialStock(props) {
    if (hasPermission('inventory:view')) return <InventoryPicker {...props} />;
    if (hasPermission('product:view')) return <ProductPicker add={props.add} />;
    return <p>Product or inventory access is required to browse items.</p>;
}

function InventoryPicker({ items, add }) {
    const [page, setPage] = useState(1);
    const [q, search] = useState('');
    const [units, showUnits] = useState(false);
    const branchId = getSession()?.user.branchId;
    const { loading, error, data, retry } = useInventory(units ? 'units' : 'summary',
        { branchId, page, q, status: units ? 'AVAILABLE' : undefined });
    const rows = data?.rows.filter(row => validReference(row.productId) && (units
        ? row.branchId === branchId && row.status === 'AVAILABLE' && !row.pendingReturn && validReference(row.id)
        : row.branches.some(b => b.branchId === branchId && b.availableQuantity > 0)));
    return <div className="space-y-2">
        <h3 className="font-semibold">Add from branch stock</h3>
        <form className="flex flex-wrap gap-2" onSubmit={event => {
            event.preventDefault();
            search(event.currentTarget.elements.namedItem('search').value.trim());
            setPage(1);
        }}>
            <select aria-label="Stock type" value={units ? 'units' : 'summary'} className="rounded border p-2"
                onChange={event => { showUnits(event.target.value === 'units'); setPage(1); }}>
                <option value="summary">Products</option><option value="units">Serialized units</option>
            </select>
            <input type="search" aria-label="Search stock" name="search" className="rounded border p-2"
                placeholder={units ? 'Product or serial' : 'Product or model'} maxLength={100} />
            <button type="submit" className="text-blue-700">Search</button>
        </form>
        {loading ? <p role="status">Loading stock…</p> : error ? <p role="alert">Stock unavailable. <button
            className="underline" onClick={retry}>Retry</button></p> : <>
            {!rows?.length && <p>No available stock on this page.</p>}
            {rows?.map(row => {
                const selected = units && items.some(item => item.inventoryUnitId === row.id);
                return <div key={units ? row.id : row.productId} className="flex justify-between gap-2 border-b border-gray-200 py-2">
                    <span>{productLabel(row) || row.productId}{units && ' · ' + row.serialNumber}</span>
                    <button className="text-blue-700 disabled:text-gray-400" disabled={selected}
                        onClick={() => add({ productId: row.productId, inventoryUnitId: units ? row.id : undefined,
                            label: [productLabel(row), units && row.serialNumber].filter(Boolean).join(' · ') })}>
                        {selected ? 'Selected' : 'Add'}
                    </button>
                </div>;
            })}
            {data && <Pages page={page} setPage={setPage} pagination={data.pagination} />}
        </>}
    </div>;
}
