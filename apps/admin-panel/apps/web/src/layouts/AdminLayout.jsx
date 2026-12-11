
import { Outlet } from "react-router";

import AdminSidebar from "../components/sidebar/AdminSidebar.jsx";
import AdminTopbar from "../components/navbar/AdminTopbar.jsx";

export default function AdminLayout() {
    return (
        <div className="flex min-h-screen bg-slate-50">

            {/* Persistent sidebar */}
            <AdminSidebar />

            {/* Main application area */}
            <div className="flex min-w-0 flex-1 flex-col">

                {/* Persistent topbar */}
                <AdminTopbar />

                {/* Dynamic page content */}
                <main className="flex-1 overflow-y-auto p-6">
                    <Outlet />
                </main>

            </div>

        </div>
    );
}
