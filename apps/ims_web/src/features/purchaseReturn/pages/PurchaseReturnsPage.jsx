import { useState } from 'react';
import { Link } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import VendorPicker from '../../vendor/components/VendorPicker.jsx';
import { Pages } from '../../purchase/components/PurchaseList.jsx';
import { useReturns } from '../hooks/useReturns.js';
import ReturnState from '../components/ReturnState.jsx';
import ReturnList from '../components/ReturnList.jsx';

export default function PurchaseReturnsPage({ approvals = false }) {
    const title = approvals ? 'Purchase Return Approvals' : 'Purchase Returns';
    return (
        <AppLayout title={title}>
            <section className="space-y-5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h1 className="text-xl font-semibold text-gray-800">{title}</h1>
                    {!approvals && <Link className="rounded-md bg-blue-600 px-4 py-2 text-white" to="new">Create Purchase Return</Link>}
                </div>
                <Directory approvals={approvals} />
            </section>
        </AppLayout>
    );
}

function Directory({ approvals }) {
    const [page, setPage] = useState(1);
    const [vendor, setVendor] = useState(null);
    const [filters, setFilters] = useState(approvals ? { actionable: true } : { status: '' });
    const result = useReturns('directory', null, {
        page, ...(vendor && { vendorId: vendor.id }),
        ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
    });
    const bind = key => ({
        value: filters[key] ?? '',
        onChange: event => {
            setPage(1);
            setFilters({ ...filters, [key]: event.target.value });
        },
    });
    const field = 'min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2';
    return (
        <>
            <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <VendorPicker settlement value={vendor} change={value => { setVendor(value); setPage(1); }} />
                {!approvals && <select aria-label="Return status" className={field} {...bind('status')}>
                    <option value="">All statuses</option>
                    <option value="pending_approval">Pending approval</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                </select>}
                <label className={field}>From <input type="date" max={filters.to} {...bind('from')} /></label>
                <label className={field}>To <input type="date" min={filters.from} {...bind('to')} /></label>
            </div>
            {!result.data ? <ReturnState result={result} /> : <>
                <ReturnList rows={result.data.rows} />
                <Pages page={page} setPage={setPage} pagination={result.data.pagination} />
            </>}
        </>
    );
}
