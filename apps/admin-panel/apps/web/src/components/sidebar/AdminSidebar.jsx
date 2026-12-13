
import { NavLink, useNavigate } from "react-router";
import {
    LayoutDashboard,
    Building2,
    CreditCard,
    Package,
    Users,
    ChartNoAxesCombined,
    Activity,
    Settings,
    LogOut,
    Layers,
} from "lucide-react";

import { logout } from "../../modules/auth/services/authService";

const navigation = [
    {
        name: "Dashboard",
        path: "/dashboard",
        icon: LayoutDashboard,
    },
    {
        name: "Organizations",
        path: "/tenants",
        icon: Building2,
    },
    {
        name: "Subscriptions & Payments",
        path: "/subscriptions",
        icon: CreditCard,
    },
    // {
    //     name: "Packages & Plans",
    //     path: "/packages",
    //     icon: Package,
    // },
    // {
    //     name: "Administrators",
    //     path: "/administrators",
    //     icon: Users,
    // },
    // {
    //     name: "Reports & Analytics",
    //     path: "/reports",
    //     icon: ChartNoAxesCombined,
    // },
    // {
    //     name: "System Activity",
    //     path: "/activity",
    //     icon: Activity,
    // },
    {
        name: "Settings",
        path: "/settings",
        icon: Settings,
    },
];

export default function AdminSidebar() {
    const navigate = useNavigate();

    function handleLogout() {
        logout();
        navigate("/", { replace: true });
    }

    return (
        <aside className="flex h-screen w-64 shrink-0 flex-col bg-[#17283B] text-white">

            {/* Branding */}
            <div className="flex h-20 items-center gap-3 border-b border-slate-700 px-6">

                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600">
                    <Layers size={23} />
                </div>

                <div>
                    <h1 className="text-lg font-bold tracking-wide">
                        OmniLend
                    </h1>

                    <p className="text-xs text-slate-400">
                        PLATFORM ADMIN
                    </p>
                </div>

            </div>

            {/* Navigation */}
            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-6">

                <p className="mb-4 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Main Menu
                </p>

                {navigation.map((item) => {
                    const Icon = item.icon;

                    return (
                        <NavLink
                            key={item.path}
                            to={item.path}
                            className={({ isActive }) =>
                                `flex items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors ${
                                    isActive
                                        ? "bg-teal-600 text-white"
                                        : "text-slate-300 hover:bg-slate-700 hover:text-white"
                                }`
                            }
                        >
                            <Icon size={19} />

                            <span>{item.name}</span>
                        </NavLink>
                    );
                })}

            </nav>

            {/* Logout */}
            <div className="border-t border-slate-700 p-3">

                <button
                    onClick={handleLogout}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm text-red-300 transition-colors hover:bg-red-500/10 hover:text-red-200"
                >
                    <LogOut size={19} />

                    <span>Logout</span>
                </button>

            </div>

        </aside>
    );
}
