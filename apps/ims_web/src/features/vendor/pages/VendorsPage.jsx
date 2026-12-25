import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Plus } from 'lucide-react';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { VendorFeedback } from '../components/VendorRecord.jsx';
import useVendors from '../utils/useVendors.js';
import { getSession } from '../../auth/utils/authSession.js';

export default function VendorsPage() {
    const { state } = useLocation();
    const [search, setSearch] = useState(state?.query || '');
    const [status, setStatus] = useState(state?.status || 'all');
    const [page, setPage] = useState(state?.page || 1);
    const manager = getSession()?.user.accountType === 'tenant_manager';
    const query = search.trim();
    const result = useVendors({ query, status, page });
    const { rows, pagination } = result;
    const directory = { query, status, page };

    return (
        <AppLayout title="Vendors">
            <div className="space-y-5 text-sm">
                <div>
                    <h1 className="text-xl font-semibold text-gray-800">Vendors</h1>
                    <p className="mt-1 text-gray-500">Find suppliers and manage their business and contact information.</p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                    <input type="search" aria-label="Search vendors" placeholder="Search by name or phone"
                        maxLength={100} value={search}
                        onChange={event => { setSearch(event.target.value); setPage(1); }}
                        className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-3 py-2 disabled:bg-gray-100" />
                    <select aria-label="Vendor status" value={status}
                        onChange={event => { setStatus(event.target.value); setPage(1); }}
                        className="rounded-md border border-gray-300 bg-white px-3 py-2 disabled:text-gray-500">
                        <option value="all">All statuses</option>
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                    </select>
                    {manager && <Link to="register" state={directory} className="flex items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700">
                        <Plus size={17} /> Register Vendor
                    </Link>}
                </div>
                <div className="rounded-lg border border-gray-200 bg-white">
                    {!rows ? <div className="p-5"><VendorFeedback {...result} /></div>
                        : !rows.length ? <p className="p-5">{query || status !== 'all' ? 'No matching vendors.' : 'No vendors registered.'}</p>
                        : (
                            <table className="block w-full text-left md:table md:table-fixed">
                                <thead className="hidden bg-gray-50 text-gray-600 md:table-header-group">
                                    <tr>{['Vendor', 'Phone', 'Email', 'Status'].map(label =>
                                        <th className="p-4 font-medium" key={label}>{label}</th>)}</tr>
                                </thead>
                                <tbody className="block divide-y divide-gray-200 md:table-row-group">
                                    {rows.map(row => (
                                        <tr key={row.id} className="block p-4 wrap-anywhere md:table-row">
                                            <td className="block font-medium text-blue-700 md:table-cell md:p-4">
                                                <Link to={String(row.id)} state={directory}>{row.name}</Link>
                                                <p className="text-xs text-gray-500">{row.vendorCode}</p>
                                            </td>
                                            <td className="block md:table-cell md:p-4">{row.phone || 'No phone'}</td>
                                            <td className="block md:table-cell md:p-4">{row.email || 'No email'}</td>
                                            <td className="block md:table-cell md:p-4">{row.isActive ? 'Active' : 'Inactive'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                </div>
                {pagination && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <p>{pagination.total} vendors</p>
                        <div className="flex items-center gap-3">
                            <button disabled={page <= 1} onClick={() => setPage(page - 1)}
                                className="rounded-md border border-gray-300 px-3 py-2 disabled:opacity-50">Previous</button>
                            <span>Page {page} of {Math.max(1, pagination.totalPages)}</span>
                            <button disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}
                                className="rounded-md border border-gray-300 px-3 py-2 disabled:opacity-50">Next</button>
                        </div>
                    </div>
                )}
            </div>
        </AppLayout>
    );
}
