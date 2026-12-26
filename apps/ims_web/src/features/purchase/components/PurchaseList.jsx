import { validReference } from '../../../shared/utils/navigation.js';
import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { useDirectoryState, useRestoreScroll } from '../../../shared/hooks/useDirectoryState.js';
import { pendingReviewFilter } from '../../auth/utils/portalAccess.js';
import { useApprovalPage } from '../../approvals/hooks/useApprovalCount.js';
import { PurchaseQueue } from '../utils/purchaseQueue.js';
import { hasPermission } from '../../auth/utils/authSession.js';
import { useEffect, useState } from 'react';
import VendorPicker from '../../vendor/components/VendorPicker.jsx';
import { displayAmount } from '../../vendorPayment/utils/allocations.js';
import { listPurchases } from '../services/purchaseService.js';
import usePurchaseData from '../hooks/usePurchaseData.js';
import useProducts from '../../product/hooks/useProducts.js';
import ProductSearch from '../../product/components/ProductSearch.jsx';
import { productLabel } from '../utils/productLabel.js';

const field = 'min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2';
const statuses = ['draft', 'pending_approval', 'approved', 'received', 'rejected', 'cancelled'];

export default function PurchaseList({ approvals = false, vendorId }) {
    const [query, setQuery] = useDirectoryState('query', '');
    const [selection, setVendor] = useDirectoryState('vendor', !approvals && hasPermission('vendor:view') && validReference(vendorId)
        ? { id: vendorId, name: vendorId } : null);
    const [filters, setFilters] = useDirectoryState('filters', approvals ? {} : { status: '' });
    const [page, setPage] = useDirectoryState('page', 1);
    useEffect(() => {
        if (query.trim() === (filters.q ?? '')) return;
        const timer = setTimeout(() => {
            setPage(1);
            setFilters(current => ({ ...current, q: query.trim() }));
        }, 300);
        return () => clearTimeout(timer);
    }, [query, filters.q, setFilters, setPage]);
    const products = useProducts();
    const [selected, setSelected] = useState(null);
    const vendor = hasPermission('vendor:view') ? selection : null;
    const result = usePurchaseData(listPurchases,
        JSON.stringify({ ...filters, ...(approvals && pendingReviewFilter('purchase')),
            productId: hasPermission('product:view') ? filters.productId : undefined, vendorId: vendor?.id ?? '', page }));
    const { data, loading, error, retry } = result;
    const filtered = vendor || Object.entries(filters).some(([key, value]) => key !== 'actionable' && value);
    useApprovalPage(PurchaseQueue, approvals, filtered, result);
    const bind = key => ({
        value: filters[key] ?? '',
        onChange: event => {
            setPage(1);
            setFilters({ ...filters, [key]: event.target.value });
        },
    });
    useRestoreScroll(!loading);
    const rows = data?.rows;
    return (
        <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <input aria-label="Search purchases" type="search" maxLength={100} placeholder="Purchase reference" className={field} value={query} onChange={event => setQuery(event.target.value)} />
                {!approvals && <select aria-label="Status" className={field} {...bind('status')}>
                    <option value="">All statuses</option>
                    {statuses.map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
                </select>}
                {hasPermission('product:view') && <><ProductSearch products={products} />
                <select aria-label="Product" className={field} value={filters.productId ?? ''} onChange={event => {
                    setSelected(products.rows.find(item => item.id === event.target.value));
                    bind('productId').onChange(event);
                }}>
                    <option value="">All products</option>
                    {filters.productId && !selected && !products.rows.some(item => item.id === filters.productId) &&
                        <option value={filters.productId}>{filters.productId}</option>}
                    {selected && !products.rows.some(item => item.id === selected.id) &&
                        <option value={selected.id}>{productLabel(selected)}</option>}
                    {products.rows.map(item => <option key={item.id} value={item.id}>{productLabel(item)}</option>)}
                </select></>}
                <label className={field}>From <input type="date" max={filters.toDate} {...bind('fromDate')} /></label>
                <label className={field}>To <input type="date" min={filters.fromDate} {...bind('toDate')} /></label>
                {hasPermission('vendor:view') && <VendorPicker settlement value={vendor} change={value => { setVendor(value && { id: value.id, name: value.name }); setPage(1); }} />}
            </div>
            {loading && <p role="status">Loading purchases…</p>}
            {error && <p role="alert">{error} <button onClick={retry}>Retry</button></p>}
            {rows && <>
                {!rows.length ? <p>No matching purchases.</p> : (
                    <div className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
                        <div className="hidden grid-cols-6 gap-3 bg-gray-50 p-4 font-medium md:grid">
                            {['Reference', 'Vendor', 'Date', 'Quantity', 'Total', 'Status'].map(label => <span key={label}>{label}</span>)}
                        </div>
                        {rows.map(row => (
                            <div key={row.id} className="grid grid-cols-2 gap-3 p-4 wrap-anywhere md:grid-cols-6">
                                <RecordLink to={String(row.id)} className="font-medium text-blue-700">{row.referenceNumber || row.id}</RecordLink>
                                <span>{row.vendor.name}</span><span>{row.purchaseDate}</span><span>{row.totalQuantity}</span>
                                <span>{displayAmount(row.totalAmount)}</span><span>{row.status.replaceAll('_', ' ')}</span>
                            </div>
                        ))}
                    </div>
                )}
                <Pages page={page} setPage={setPage} pagination={data.pagination} />
            </>}
        </>
    );
}

export function Pages({ page, setPage, pagination }) {
    if (page === 1 && pagination.totalPages <= 1) return null;
    if (page > Math.max(1, pagination.totalPages)) {
        return <p role="status">This page is no longer available. <button type="button" className="underline" onClick={() => setPage(1)}>First page</button></p>;
    }
    return (
        <nav className="flex flex-wrap items-center gap-3">
            <button type="button" className={field} disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} · {pagination.total} records</span>
            <button type="button" className={field} disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </nav>
    );
}
