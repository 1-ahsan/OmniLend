import { TransferQueue, useTransfers } from '../../features/stockTransfer/hooks/useTransfers.js';
import { ReturnQueue, useReturns } from '../../features/purchaseReturn/hooks/useReturns.js';
import { PaymentQueue, usePayments } from '../../features/vendorPayment/hooks/usePayments.js';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { clearSession, getSession, hasPermission, permissionState, sessionRevision, subscribeSession } from '../../features/auth/utils/authSession.js';
import { PurchaseQueue, loadQueue } from '../../features/purchase/utils/purchaseQueue.js';
import usePurchaseData from '../../features/purchase/hooks/usePurchaseData.js';
import { ApprovalQueueProvider } from '../../features/product/components/ApprovalQueue.jsx';
import useApprovalCounts, { categories } from '../../features/approvals/hooks/useApprovalCounts.js';
import { NavLink, useLocation } from 'react-router-dom';
import {
    ClipboardCheck,
    LayoutDashboard,
    Users,
    Package,
    ShoppingCart,
    Warehouse,
    ChevronDown,
    CreditCard,
    BarChart3,
    FileText,
    Menu,
    PanelLeftClose,
    PanelLeftOpen,
    X,
    LogOut,
} from 'lucide-react';

function moduleNavigation(base) {
    return [
        {
            label: 'Procurement',
            icon: ShoppingCart,
            links: [
                ['Vendors', `${base}/vendors`],
                ['Purchases', `${base}/purchases`],
                ['Vendor Payments', `${base}/vendor-payments`],
                ['Purchase Returns', `${base}/purchase-returns`],
            ],
        },
        {
            label: 'Inventory',
            icon: Warehouse,
            links: [
                ['Stock Overview', `${base}/stock-overview`],
                ...(base === '/manager' ? [['Stock Transfers', `${base}/stock-transfers`]] : []),
            ],
        },
    ];
}

const managerNavigation = [
    { label: 'Dashboard', path: '/manager', icon: LayoutDashboard },
    { label: 'Customers', path: '/manager/customers', icon: Users },
    {
        label: 'Products & Plans',
        icon: Package,
        path: '/manager/products',
    },
    {
        label: 'Approvals',
        icon: ClipboardCheck,
        links: [
            ['Overview', '/manager/approvals'],
            ...categories,
        ],
    },
    ...moduleNavigation('/manager'),
    { label: 'Payments', path: '/manager/payments', icon: CreditCard },
    { label: 'Reports', path: '/manager/reports', icon: BarChart3 },
    { label: 'Audit Logs', path: '/manager/audit-logs', icon: FileText },
];

const operatorNavigation = [
    { label: 'Dashboard', path: '/data-operator', icon: LayoutDashboard },
    { label: 'Customers', path: '/data-operator/customers', icon: Users },
    { label: 'Products & Plans', path: '/data-operator/products', icon: Package },
    ...moduleNavigation('/data-operator'),
    { label: 'Payments', path: '/data-operator/payments', icon: CreditCard },
];

export default function AppLayout(props) {
    const revision = useSyncExternalStore(subscribeSession, sessionRevision);
    return <SessionLayout key={revision} {...props} />;
}

function SessionLayout(props) {
    const user = getSession()?.user;
    const scope = user?.accountType === 'tenant_manager' && user.branchId
        ? JSON.stringify([user.tenantId, user.id, user.branchId]) : null;
    const transfers = useTransfers(scope ? 'badge' : null);
    const returns = useReturns(scope ? 'queue' : null);
    const payments = usePayments(scope ? 'queue' : null);
    const purchases = usePurchaseData(loadQueue, scope);
    return (
        <ApprovalQueueProvider>
            <PurchaseQueue.Provider value={purchases}>
                <PaymentQueue.Provider value={payments}>
                    <ReturnQueue.Provider value={returns}>
                        <TransferQueue.Provider value={transfers}>
                            <LayoutContent {...props} />
                        </TransferQueue.Provider>
                    </ReturnQueue.Provider>
                </PaymentQueue.Provider>
            </PurchaseQueue.Provider>
        </ApprovalQueueProvider>
    );
}

function LayoutContent({ title, children }) {
    const { pathname } = useLocation();
    const { items, total, refreshBadges } = useApprovalCounts();
    const counts = Object.fromEntries(items.map(item => [item.path, item.pending]));
    counts['/manager/approvals'] = total;
    useEffect(() => {
        if (getSession()?.user.accountType !== 'tenant_manager') return;
        window.addEventListener('focus', refreshBadges);
        return () => window.removeEventListener('focus', refreshBadges);
    }, [refreshBadges]);
    const user = getSession()?.user;
    const manager = user?.accountType === 'tenant_manager';
    useSyncExternalStore(subscribeSession, permissionState);
    const navigation = (manager ? managerNavigation : operatorNavigation).filter(item =>
        !item.path?.endsWith('/products') || hasPermission('product:view'));
    const activeGroup = navigation.find(item =>
        item.links?.some(([, to]) => pathname === to || pathname.startsWith(`${to}/`))
    )?.label;
    const [openGroups, setOpenGroups] = useState(() => activeGroup ? { [activeGroup]: true } : {});
    const role = manager ? 'Manager' : 'Data Operator';
    const fullName = user?.fullName?.trim();
    const identity = fullName || user?.email || role;
    const designation = user?.designation?.trim() || role;
    const parts = identity.split(/\s+/);
    const initials = (parts[0][0] + (parts.length > 1 ? parts.at(-1)[0] : '')).toUpperCase();
    const drawer = useRef(null);
    const [collapsed, setCollapsed] = useState(() => sessionStorage.getItem('sidebarCollapsed') === 'true');

    useEffect(() => {
        const desktop = window.matchMedia('(min-width: 64rem)');
        const closeDrawer = () => drawer.current?.close();
        desktop.addEventListener('change', closeDrawer);
        return () => desktop.removeEventListener('change', closeDrawer);
    }, []);

    function toggleSidebar() {
        sessionStorage.setItem('sidebarCollapsed', String(!collapsed));
        setCollapsed(!collapsed);
    }

    function sidebar(mobile) {
        const compact = !mobile && collapsed;
        const Toggle = mobile ? X : compact ? PanelLeftOpen : PanelLeftClose;
        const label = mobile ? 'Close navigation' : compact ? 'Expand sidebar' : 'Collapse sidebar';
        const itemStyle = `flex items-center gap-3 rounded-md px-3 py-3 text-sm text-gray-600 hover:bg-gray-50 ${compact ? 'justify-center' : ''}`;

        return (
            <>
                <div className={`flex h-16 shrink-0 items-center px-3 ${compact ? 'justify-center' : 'justify-between'}`}>
                    {!compact && <span className="pl-3 text-xl font-semibold text-gray-800">OmniLend</span>}
                    <button
                        type="button"
                        title={label}
                        aria-label={label}
                        onClick={mobile ? () => drawer.current.close() : toggleSidebar}
                        className="rounded-md p-2.5 text-gray-600 hover:bg-gray-100"
                    >
                        <Toggle size={19} />
                    </button>
                </div>
                <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
                    {navigation.map(({ label, path, icon: Icon, links }) => links ? (
                        <div key={label}>
                            <button
                                type="button"
                                aria-label={label}
                                aria-expanded={!compact && Boolean(openGroups[label])}
                                title={compact ? label : undefined}
                                className={`${itemStyle} w-full ${activeGroup === label ? 'bg-gray-100 font-medium text-gray-900' : ''}`}
                                onClick={() => {
                                    if (compact) toggleSidebar();
                                    setOpenGroups(current => ({
                                        ...current,
                                        [label]: compact || !current[label],
                                    }));
                                }}
                            >
                                <Icon size={18} />
                                {!compact && <>{label}<ChevronDown size={16} className={`ml-auto ${openGroups[label] ? 'rotate-180' : ''}`} /></>}
                            </button>
                            {!compact && openGroups[label] && (
                                <div className="ml-5 border-l border-gray-200 pl-2">
                                    {links.map(([name, to]) => (
                                        <NavLink
                                            key={to}
                                            to={to}
                                            end={to === '/manager/approvals'}
                                            onClick={mobile ? () => drawer.current.close() : undefined}
                                            className={`${itemStyle} aria-[current=page]:bg-gray-100 aria-[current=page]:font-medium aria-[current=page]:text-gray-900`}
                                        >
                                            {name}
                                            {counts[to] > 0 && (
                                                <span className="ml-auto rounded-full bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white">{counts[to]}</span>
                                            )}
                                        </NavLink>
                                    ))}
                                </div>
                            )}
                        </div>
                    ) : (
                        <NavLink
                            key={path}
                            to={path}
                            end={label === 'Dashboard'}
                            title={compact ? label : undefined}
                            aria-label={label}
                            onClick={mobile ? () => drawer.current.close() : undefined}
                            className={`${itemStyle} aria-[current=page]:bg-gray-100 aria-[current=page]:font-medium aria-[current=page]:text-gray-900`}
                        >
                            <Icon size={18} />
                            {!compact && label}
                        </NavLink>
                    ))}
                </nav>
                <div className="shrink-0 border-t border-gray-200 p-3">
                    <button
                        type="button"
                        onClick={() => clearSession()}
                        title={compact ? 'Logout' : undefined}
                        aria-label="Logout"
                        className={`${itemStyle} w-full`}
                    >
                        <LogOut size={18} />
                        {!compact && 'Logout'}
                    </button>
                </div>
            </>
        );
    }

    return (
        <div className="flex min-h-dvh bg-gray-50">
            <aside className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-gray-200 bg-white lg:flex ${collapsed ? 'w-18' : 'w-60'}`}>
                {sidebar(false)}
            </aside>
            <dialog
                ref={drawer}
                aria-label="Navigation"
                className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-68 max-w-[90vw] flex-col bg-white open:flex backdrop:bg-black/30"
                onClick={event => {
                    if (event.clientX > event.currentTarget.getBoundingClientRect().right) drawer.current.close();
                }}
            >
                {sidebar(true)}
            </dialog>
            <div className="min-w-0 flex-1">
                <header className="flex min-h-16 items-center gap-2 border-b border-gray-200 bg-white px-3 sm:px-6">
                    <button
                        type="button"
                        aria-label="Open navigation"
                        aria-haspopup="dialog"
                        onClick={() => drawer.current.showModal()}
                        className="rounded-md p-2.5 text-gray-600 hover:bg-gray-100 lg:hidden"
                    >
                        <Menu size={20} />
                    </button>
                    <h2 className="min-w-0 wrap-anywhere text-sm font-medium text-gray-800 sm:text-base">{title}</h2>
                    <NavLink
                        to={manager ? '/manager/profile' : '/data-operator/profile'}
                        aria-label={`Profile, ${identity}, ${designation}`}
                        title="Profile"
                        className="ml-auto flex shrink-0 items-center gap-3 rounded-md p-1 hover:bg-gray-50 aria-[current=page]:bg-blue-50"
                    >
                        <span className="grid size-9 place-items-center rounded-full bg-blue-100 font-semibold text-blue-700">
                            {initials}
                        </span>
                        <span className="block max-w-[31vw] sm:max-w-60">
                            <span className="block truncate text-xs font-medium text-gray-800 sm:text-sm">{identity}</span>
                            <span className="block truncate text-xs text-gray-500">{designation}</span>
                        </span>
                    </NavLink>
                </header>
                <main className="p-4 sm:p-6 lg:p-8">
                    {children}
                </main>
            </div>
        </div>
    );
}
