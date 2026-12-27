import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { useRestoreScroll } from '../../../shared/hooks/useDirectoryState.js';
import { useLocation, useSearchParams } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { getSession } from '../../auth/utils/authSession.js';
import { Pages } from '../../purchase/components/PurchaseList.jsx';
import { productLabel } from '../../purchase/utils/productLabel.js';
import InventoryState from '../components/InventoryState.jsx';
import MovementHistory from '../components/MovementHistory.jsx';
import StockSummary from '../components/StockSummary.jsx';
import StockTable from '../components/StockTable.jsx';
import useInventory from '../hooks/useInventory.js';
import { movementTypes, statuses } from '../services/inventoryService.js';
import { inventoryPath, label, unitStatus } from '../utils/inventoryScope.js';

const field = 'min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2';
const views = { summary: 'Stock by product', units: 'Serialized units', movements: 'Stock movements' };

export default function StockOverviewPage() {
    return (
        <AppLayout title="Stock Overview">
            <div className="space-y-5 text-sm text-gray-800">
                <h1 className="text-xl font-semibold">Stock Overview</h1>
                <Directory />
            </div>
        </AppLayout>
    );
}

export function Directory({ productId, unitId }) {
    const [params, setParams] = useSearchParams();
    const location = useLocation();
    const current = getSession()?.user.branchId;
    const view = params.get('view');
    const kind = unitId ? 'history' : Object.hasOwn(views, view) ? view : productId ? 'units' : 'summary';
    const moving = kind === 'movements' || kind === 'history';
    const page = /^[1-9]\d{0,8}$/.test(params.get('page')) ? Number(params.get('page')) : 1;
    const branchId = params.get('branchId') || '';
    const q = params.get('q') || '';
    const filters = { page, branchId, productId: productId || params.get('productId'), q: q.trim() };
    if (kind !== 'summary') {
        filters.fromDate = params.get('fromDate');
        filters.toDate = params.get('toDate');
        if (moving) filters.movementType = params.get('movementType');
        else filters.status = params.get('status');
    }
    const options = useInventory('options');
    const branches = options.data?.branches;
    const result = useInventory(kind, filters, unitId);
    const count = useInventory(kind === 'summary' && !q ? 'units' : null, { ...filters, status: 'AVAILABLE', limit: 1, page: 1 });
    useRestoreScroll(!result.loading);
    const { rows, pagination } = result.data ?? {};

    function update(key, value) {
        const next = new URLSearchParams(params);
        next.delete('page');
        if (value) next.set(key, value);
        else next.delete(key);
        if (key === 'view') {
            for (const filter of ['movementType', 'status', 'fromDate', 'toDate']) next.delete(filter);
        }
        setParams(next, { replace: key !== 'page', state: location.state });
    }

    const bind = key => ({
        value: params.get(key) || '',
        onChange: event => update(key, event.target.value),
    });
    return (
        <section className="space-y-4">
            {unitId ? <h2 className="font-semibold">Unit movement history</h2> : (
                <nav aria-label="Inventory views" className="flex flex-wrap gap-3">
                    {Object.entries(views).map(([key, name]) => (
                        <button type="button" key={key} aria-pressed={kind === key}
                            className={field + ' aria-pressed:border-blue-600 aria-pressed:text-blue-700'}
                            onClick={() => update('view', key)}>{name}</button>
                    ))}
                </nav>
            )}
            {location.search && <button type="button" className="text-blue-700" onClick={() => setParams({}, { replace: true, state: location.state })}>Reset filters</button>}
            {options.error && <InventoryState result={options} />}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {!unitId && <form className="flex min-w-0 gap-2" onSubmit={event => {
                    event.preventDefault();
                    update('q', event.currentTarget.elements.namedItem('q').value.trim());
                }}>
                    <input type="search" key={q} name="q" defaultValue={q} maxLength={100} aria-label="Search stock"
                        placeholder="Product, model, serial or IMEI" className={field + ' flex-1'} />
                    <button type="submit" className="text-blue-700">Search</button>
                    {q && <button type="button" onClick={() => update('q', '')}>Clear</button>}
                </form>}
                {!unitId && !productId && <select className={field} aria-label="Product" {...bind('productId')}>
                    <option value="">All products</option>
                    {params.get('productId') && !options.data?.products.has(params.get('productId')) &&
                        <option value={params.get('productId')}>Selected product</option>}
                    {Array.from(options.data?.products.values() ?? [], item =>
                        <option key={item.productId} value={item.productId}>{productLabel(item)}</option>)}
                </select>}
                <select className={field} aria-label="Branch" {...bind('branchId')}>
                    <option value="">All branches</option>
                    {branchId && !branches?.has(branchId) && <option value={branchId}>Selected branch</option>}
                    {Array.from(branches ?? [], ([id, name]) => (
                        <option value={id} key={id}>{name}{id === current ? ' (current)' : ''}</option>
                    ))}
                </select>
                {kind !== 'summary' && <>
                    <select className={field} aria-label={moving ? 'Movement type' : 'Unit status'}
                        {...bind(moving ? 'movementType' : 'status')}>
                        <option value="">{moving ? 'All movement types' : 'All unit statuses'}</option>
                        {(moving ? movementTypes : statuses).map(value => <option value={value} key={value}>{label(value)}</option>)}
                    </select>
                    <label className={field}>{moving ? 'Moved' : 'Received'} from (UTC) <input type="date"
                        max={filters.toDate || undefined} {...bind('fromDate')} /></label>
                    <label className={field}>To (UTC) <input type="date" min={filters.fromDate || undefined} {...bind('toDate')} /></label>
                </>}
            </div>
            {kind === 'summary' && <p className="text-gray-500">Quantities cover matching branches. Search for a serial or IMEI under Serialized units to inspect individual records.</p>}
            {kind === 'summary' && count.error && <InventoryState result={count} />}
            {!rows ? <InventoryState result={result} /> : <>
                <StockSummary kind={kind} total={pagination.total}
                    available={kind === 'summary' && !q ? count.data?.pagination.total : null} />
                {!rows.length ? <p>No matching inventory records.</p> : moving ?
                    <MovementHistory movements={rows} branches={branches} unitId={unitId} /> :
                    kind === 'units' ? <StockTable rows={rows} columns={[
                        ['Serial number', row => <RecordLink className="font-medium text-blue-700"
                            to={inventoryPath() + '/units/' + row.id}>{row.serialNumber}</RecordLink>],
                        ['IMEIs', row => row.imeis.join(', ') || '—'],
                        ['Product', row => productLabel(row)],
                        ['Branch', row => row.branchName],
                        ['Status', unitStatus],
                        ['Received (UTC)', row => row.receivedAt?.slice(0, 10)],
                    ]} /> : <StockTable rows={rows.map(row => ({ ...row, id: row.productId }))} columns={[
                        ['Product', row => <RecordLink className="font-medium text-blue-700"
                            to={inventoryPath() + '/' + row.id + (branchId ? '?branchId=' + encodeURIComponent(branchId) : '')}>{productLabel(row)}</RecordLink>],
                        ['Available', row => row.availableQuantity],
                        ['Available by branch', row => row.branches.map(item => (
                            <RecordLink key={item.branchId} className="block text-blue-700"
                                to={inventoryPath() + '/' + row.id + '?branchId=' + item.branchId}>
                                {item.branchName} · {item.availableQuantity}
                            </RecordLink>
                        ))],
                    ]} />}
                <Pages page={page} setPage={value => update('page', value)} pagination={pagination} />
            </>}
        </section>
    );
}
