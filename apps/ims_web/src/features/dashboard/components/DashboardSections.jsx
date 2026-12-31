import DashboardMetrics from './DashboardMetrics.jsx';
import { useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { getSession, permissionState, subscribeSession } from '../../auth/utils/authSession.js';
import { canOpen } from '../../auth/utils/portalAccess.js';
import { homePath } from '../../../shared/utils/navigation.js';
import useApprovalCounts from '../../approvals/hooks/useApprovalCounts.js';
import { allowed } from '../../person/utils/correction.js';
import SaleDraftShortcuts from './SaleDraftShortcuts.jsx';

const heading = 'text-base font-semibold text-gray-800';
const quick = [
    ['purchases/new', 'New Purchase'],
    ['vendor-payments/new', 'Record Vendor Payment'],
    ['purchase-returns/new', 'New Purchase Return'],
];
const inventory = [['stock-overview', 'Stock Overview'], ['stock-transfers', 'Stock Transfers']];
const procurement = [
    ['purchases', 'Purchases'], ['vendors', 'Vendors'],
    ['vendor-payments', 'Vendor Payments'], ['purchase-returns', 'Purchase Returns'],
];
const identity = [
    ['persons', 'Persons'], ['customers', 'Customers'], ['guarantors', 'Guarantors'],
    ['person-corrections', 'Person Corrections'],
];
const products = [['products', 'Browse products and plans'], ['products/add', 'Add Product']];

function DashboardHeading({ role }) {
    const { user } = getSession() ?? {};
    const branch = user?.branch;
    const location = user?.branchId && [branch?.name, branch?.code].filter(Boolean).join(' · ');
    return <div className="wrap-anywhere">
        <h1 className="text-xl font-semibold text-gray-800">Welcome, {user?.fullName?.trim() || role}</h1>
        <p className="mt-1 text-gray-500">{[user?.designation?.trim() || role, location].filter(Boolean).join(' · ')}</p>
    </div>;
}

function queueStatus(item) {
    if (item.reviewOnly) return 'Rejection access only';
    if (item.loading) return 'Loading…';
    if (item.error || item.pending === null) return 'Unavailable';
    return item.pending === 0 ? 'No pending requests' : item.pending + ' actionable';
}

function reviewsCorrections() {
    return allowed('approve') || allowed('reject');
}

function PendingApprovals() {
    const { items } = useApprovalCounts();
    const corrections = reviewsCorrections();
    if (!items.length && !corrections) return null;
    return <section className="space-y-2 lg:col-span-2">
        <h2 className={heading}>Pending approvals</h2>
        <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-gray-200 bg-gray-200 sm:grid-cols-2 xl:grid-cols-3">
            {items.map(item => <li key={item.path} className="flex flex-wrap items-center gap-2 bg-white px-4 py-3">
                <Link className="flex-1 text-blue-700 hover:underline" to={item.path}>{item.name}</Link>
                <span className="text-gray-600">{queueStatus(item)}</span>
                {item.error && item.retry && <button type="button" onClick={item.retry}
                    aria-label={'Retry ' + item.name} className="text-blue-700 hover:underline">Retry</button>}
            </li>)}
            {corrections && <li className="bg-white px-4 py-3">
                <Link className="text-blue-700 hover:underline" to="/manager/person-corrections">Person Corrections</Link>
                <span className="ml-2 text-gray-600">{allowed('approve') ? 'View queue' : 'Rejection access only'}</span>
            </li>}
        </ul>
    </section>;
}

function Links({ title, entries = [], list = false, create = false }) {
    const links = entries.filter(([path]) => canOpen(path)
        && (path !== 'person-corrections' || !reviewsCorrections()));
    const drafts = (list && canOpen('sale-drafts')) || (create && canOpen('sale-drafts/new'));
    if (!links.length && !drafts) return null;
    return <section className="space-y-2">
        <h2 className={heading}>{title}</h2>
        <nav aria-label={title} className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {drafts && <SaleDraftShortcuts list={list} create={create} />}
            {links.map(([path, label]) => <Link key={path} to={homePath() + '/' + path}
                className="rounded-md border border-gray-300 bg-white px-4 py-2 hover:bg-gray-50">
                {label}
            </Link>)}
        </nav>
    </section>;
}

export default function DashboardSections({ manager = false }) {
    useSyncExternalStore(subscribeSession, permissionState);
    const stock = <Links title="Inventory" entries={inventory} />;
    const purchasing = <Links title="Procurement" entries={procurement} />;
    return <div className="space-y-5 text-sm text-gray-700">
        <DashboardHeading role={manager ? 'Manager' : 'Data Operator'} />
        <DashboardMetrics />
        <div className="grid grid-cols-1 gap-x-6 gap-y-5 lg:grid-cols-2">
            {manager ? <>
                <PendingApprovals />
                <Links title="Sales management" list create />
                {stock}
                {purchasing}
            </> : <>
                <Links title="Quick data-entry actions" entries={quick} create />
                <Links title="Sales workspace" list />
                {purchasing}
                {stock}
            </>}
            <Links title="Identity management" entries={identity} />
            <Links title="Products and Installment Plans" entries={products} />
        </div>
    </div>;
}
