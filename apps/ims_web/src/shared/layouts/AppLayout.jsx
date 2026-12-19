
import { NavLink, useNavigate } from 'react-router-dom';
import {
    LayoutDashboard,
    Users,
    Package,
    ClipboardList,
    CheckCircle,
    CreditCard,
    BarChart3,
    FileText,
    LogOut,
} from 'lucide-react';

const managerNavigation = [
    { label: 'Dashboard', path: '/manager', icon: LayoutDashboard },
    { label: 'Customers', path: '/manager/customers', icon: Users },
    { label: 'Products & Plans', path: '/manager/products', icon: Package },
    { label: 'Plan Approvals', path: '/manager/approvals', icon: CheckCircle },
    { label: 'Payments', path: '/manager/payments', icon: CreditCard },
    { label: 'Reports', path: '/manager/reports', icon: BarChart3 },
    { label: 'Audit Logs', path: '/manager/audit-logs', icon: FileText },
];

const operatorNavigation = [
    { label: 'Dashboard', path: '/data-operator', icon: LayoutDashboard },
    { label: 'Customers', path: '/data-operator/customers', icon: Users },
    { label: 'Products & Plans', path: '/data-operator/products', icon: Package },
    { label: 'Payments', path: '/data-operator/payments', icon: CreditCard },
];

export default function AppLayout({ title, children }) {
    const navigate = useNavigate();

    const user = JSON.parse(
        sessionStorage.getItem('user') || 'null'
    );

    const navigation =
        user?.accountType === 'tenant_manager'
            ? managerNavigation
            : operatorNavigation;

    const handleLogout = () => {
        sessionStorage.removeItem('accessToken');
        sessionStorage.removeItem('user');

        navigate('/login', { replace: true });
    };

    return (
        <div className="min-h-screen bg-gray-50 flex">
            <aside className="w-60 bg-white border-r border-gray-200 p-5">
                <h1 className="text-xl font-semibold text-gray-800 mb-8">
                    OmniLend
                </h1>

                <nav className="space-y-1">
                    {navigation.map((item) => {
                        const Icon = item.icon;

                        return (
                            <NavLink
                                key={item.path}
                                to={item.path}
                                end={item.label === 'Dashboard'}
                                className={({ isActive }) =>
                                    `flex items-center gap-3 px-3 py-2 rounded-md text-sm ${
                                        isActive
                                            ? 'bg-gray-100 text-gray-900 font-medium'
                                            : 'text-gray-600 hover:bg-gray-50'
                                    }`
                                }
                            >
                                <Icon size={18} />
                                {item.label}
                            </NavLink>
                        );
                    })}
                </nav>
            </aside>

            <div className="flex-1 min-w-0">
                <header className="h-16 bg-white border-b border-gray-200 px-6 flex items-center justify-between">
                    <h2 className="font-medium text-gray-800">
                        {title}
                    </h2>

                    <div className="flex items-center gap-4">
                        <span className="text-sm text-gray-600">
                            {user?.email}
                        </span>

                        <button
                            onClick={handleLogout}
                            className="flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900"
                        >
                            <LogOut size={17} />
                            Logout
                        </button>
                    </div>
                </header>

                <main className="p-6">
                    {children}
                </main>
            </div>
        </div>
    );
}
