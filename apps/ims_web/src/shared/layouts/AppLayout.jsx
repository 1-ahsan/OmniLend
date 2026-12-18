
import { NavLink, useNavigate } from 'react-router-dom';
import { LayoutDashboard, LogOut } from 'lucide-react';

export default function AppLayout({ title, children }) {
    const navigate = useNavigate();

    const user = JSON.parse(
        sessionStorage.getItem('user') || 'null'
    );

    const handleLogout = () => {
        sessionStorage.removeItem('accessToken');
        sessionStorage.removeItem('user');

        navigate('/login', { replace: true });
    };

    return (
        <div className="min-h-screen bg-gray-50 flex">
            {/* Sidebar */}
            <aside className="w-60 bg-white border-r border-gray-200 p-5">
                <h1 className="text-xl font-semibold text-gray-800 mb-8">
                    OmniLend
                </h1>

                <NavLink
                    to={user?.accountType === 'tenant_manager'
                        ? '/manager'
                        : '/data-operator'}
                    className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2 rounded-md text-sm ${
                            isActive
                                ? 'bg-gray-100 text-gray-900 font-medium'
                                : 'text-gray-600 hover:bg-gray-50'
                        }`
                    }
                >
                    <LayoutDashboard size={18} />
                    Dashboard
                </NavLink>
            </aside>

            {/* Main section */}
            <div className="flex-1 min-w-0">
                {/* Topbar */}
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

                {/* Page content */}
                <main className="p-6">
                    {children}
                </main>
            </div>
        </div>
    );
}
