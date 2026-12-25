import { createBrowserRouter, Navigate } from 'react-router-dom';

import ReplacePasswordPage from '../features/auth/pages/ReplacePasswordPage.jsx';
import ProfilePage from '../features/auth/pages/ProfilePage.jsx';
import LoginPage from '../features/auth/pages/LoginPaje.jsx';
import ManagerDashboard from '../features/dashboard/pages/ManagerDashboard.jsx';
import DataOperatorDashboard from '../features/dashboard/pages/DataOperatorDashboard.jsx';
import ProductListPage from '../features/product/pages/ProductListPage.jsx';
import AddProductPage from '../features/product/pages/AddProductPage.jsx';
import EditProductPage from '../features/product/pages/EditProductPage.jsx';
import ViewProductPage from '../features/product/pages/ViewProductPage.jsx';

import ProtectedRoute from './ProtectedRoute';

const router = createBrowserRouter([
    {
        element: <ProtectedRoute guestOnly />,
        children: [{ path: '/login', element: <LoginPage /> }],
    },
    {
        element: <ProtectedRoute replacementOnly />,
        children: [{ path: '/replace-password', element: <ReplacePasswordPage /> }],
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
            {
                path: '/manager/profile',
                element: <ProfilePage />,
            },
            {
                path: '/manager/products',
                element: <ProductListPage />,
            },
            {
                path: '/manager/products/add',
                element: <AddProductPage />,
            },
            {
                path: '/manager/products/:id',
                element: <ViewProductPage />,
            },
            {
                path: '/manager/products/:id/edit',
                element: <EditProductPage />,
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
            {
                path: '/data-operator/profile',
                element: <ProfilePage />,
            },
            {
                path: '/data-operator/products',
                element: <ProductListPage />,
            },
            {
                path: '/data-operator/products/add',
                element: <AddProductPage />,
            },
            {
                path: '/data-operator/products/:id',
                element: <ViewProductPage />,
            },
            {
                path: '/data-operator/products/:id/edit',
                element: <EditProductPage />,
            },
        ],
    },
    {
        path: '*',
        element: <Navigate to="/login" replace />,
    },
]);

export default router;
