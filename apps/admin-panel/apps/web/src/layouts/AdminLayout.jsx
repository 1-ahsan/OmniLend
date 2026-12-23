
import { Outlet } from "react-router";

import AdminSidebar from "../components/sidebar/AdminSidebar.jsx";
import AdminTopbar from "../components/navbar/AdminTopbar.jsx";

export default function AdminLayout() {
    return (
        <div className="flex h-screen overflow-hidden bg-slate-50">

            {/* Fixed sidebar */}
            <aside className="fixed inset-y-0 left-0 z-40 h-screen">
                <AdminSidebar />
            </aside>

            {/* Main application area */}
            <div className="ml-64 flex min-w-0 flex-1 flex-col overflow-hidden">

                {/* Persistent topbar */}
                <AdminTopbar />

                {/* Only this section scrolls */}
                <main className="min-h-0 flex-1 overflow-y-auto p-6">
                    <Outlet />
                </main>

            </div>

        </div>
    );
}
