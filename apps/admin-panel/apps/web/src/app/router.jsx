
import { createBrowserRouter } from "react-router";

import LoginPage from "../modules/auth/pages/LoginPage.jsx";

function DashboardPlaceholder() {
    return <div className="p-8">Super Admin Dashboard</div>;
}

const router = createBrowserRouter([
    {
        path: "/",
        element: <LoginPage />,
    },
    {
        path: "/dashboard",
        element: <DashboardPlaceholder />,
    },
]);

export default router;
