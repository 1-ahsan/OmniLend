import { createBrowserRouter, Navigate } from 'react-router-dom';

import LoginPage from '../features/auth/pages/LoginPaje.jsx';
import ManagerDashboard from '../features/dashboard/pages/ManagerDashboard.jsx';
import DataOperatorDashboard from '../features/dashboard/pages/DataOperatorDashboard.jsx';

import ProtectedRoute from './ProtectedRoute';

const router = createBrowserRouter([
    {
        path: '/login',
        element: <LoginPage />,
    },
    {
        element: (
            <ProtectedRoute
                allowedAccountTypes={['tenant_manager']}
            />
        ),
        children: [
            {
                path: '/manager',
                element: <ManagerDashboard />,
            },
        ],
    },
    {
        element: (
            <ProtectedRoute
                allowedAccountTypes={['tenant_user']}
            />
        ),
        children: [
            {
                path: '/data-operator',
                element: <DataOperatorDashboard />,
            },
        ],
    },
    {
        path: '*',
        element: <Navigate to="/login" replace />,
    },
]);

export default router;