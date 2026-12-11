
import { createBrowserRouter } from "react-router";

import AdminLayout from "../layouts/AdminLayout.jsx";
import LoginPage from "../modules/auth/pages/LoginPage.jsx";
import DashboardPage from "../modules/dashboard/pages/DashboardPage.jsx";
import TenantsPage from "../modules/tenants/pages/TenantPage.jsx";

const router = createBrowserRouter([
    {
        path: "/",
        element: <LoginPage />,
    },
    {
        element: <AdminLayout />,
        children: [
            {
                path: "/dashboard",
                element: <DashboardPage />,
            },
            {
                path: "/tenants",
                element: <TenantsPage />,
            },
        ],
    },
]);

export default router;
