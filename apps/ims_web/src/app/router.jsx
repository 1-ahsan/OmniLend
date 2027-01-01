import FinancePage from '../features/finance/FinancePage.jsx';
import SalesPage from '../features/sales/SalesPage.jsx';
import CommercialDraftPage from '../features/saleDraft/pages/CommercialDraftPage.jsx';
import SaleDraftEditorPage from '../features/saleDraft/pages/SaleDraftEditorPage.jsx';
import SaleDraftsPage from '../features/saleDraft/pages/SaleDraftsPage.jsx';
import SaleDraftDetailsPage from '../features/saleDraft/pages/SaleDraftDetailsPage.jsx';
import CustomerDetailsPage from '../features/customer/pages/CustomerDetailsPage.jsx';
import { UnknownRoute } from '../shared/components/RecordLink.jsx';
import { createBrowserRouter, Navigate } from 'react-router-dom';

import LoginPage from '../features/auth/pages/LoginPaje.jsx';
import ReplacePasswordPage from '../features/auth/pages/ReplacePasswordPage.jsx';
import ProfilePage from '../features/auth/pages/ProfilePage.jsx';
import ApprovalsPage from '../features/approvals/pages/ApprovalsPage.jsx';
import PlanApprovalsPage from '../features/product/pages/PlanApprovalsPage.jsx';
import ManagerDashboard from '../features/dashboard/pages/ManagerDashboard.jsx';
import DataOperatorDashboard from '../features/dashboard/pages/DataOperatorDashboard.jsx';
import ProductAccess from '../features/product/components/ProductAccess.jsx';
import ProductListPage from '../features/product/pages/ProductListPage.jsx';
import AddProductPage from '../features/product/pages/AddProductPage.jsx';
import EditProductPage from '../features/product/pages/EditProductPage.jsx';
import ViewProductPage from '../features/product/pages/ViewProductPage.jsx';

import CorrectionsPage from '../features/person/pages/CorrectionsPage.jsx';
import PersonsPage from '../features/person/pages/PersonsPage.jsx';
import PersonDetailsPage from '../features/person/pages/PersonDetailsPage.jsx';
import VendorFormPage from '../features/vendor/pages/VendorFormPage.jsx';
import VendorDetailsPage from '../features/vendor/pages/VendorDetailsPage.jsx';
import VendorsPage from '../features/vendor/pages/VendorsPage.jsx';
import NewPurchasePage from '../features/purchase/pages/NewPurchasePage.jsx';
import PurchaseDetailsPage from '../features/purchase/pages/PurchaseDetailsPage.jsx';
import PurchaseApprovalsPage from '../features/purchase/pages/PurchaseApprovalsPage.jsx';
import PurchaseReviewPage from '../features/purchase/pages/PurchaseReviewPage.jsx';
import PurchasesPage from '../features/purchase/pages/PurchasesPage.jsx';
import RecordPaymentPage from '../features/vendorPayment/pages/RecordPaymentPage.jsx';
import PaymentDetailsPage from '../features/vendorPayment/pages/PaymentDetailsPage.jsx';
import VendorPaymentsPage from '../features/vendorPayment/pages/VendorPaymentsPage.jsx';
import CreateReturnPage from '../features/purchaseReturn/pages/CreateReturnPage.jsx';
import ReturnDetailsPage from '../features/purchaseReturn/pages/ReturnDetailsPage.jsx';
import PurchaseReturnsPage from '../features/purchaseReturn/pages/PurchaseReturnsPage.jsx';
import StockDetailsPage from '../features/inventory/pages/StockDetailsPage.jsx';
import StockOverviewPage from '../features/inventory/pages/StockOverviewPage.jsx';
import TransferRequestPage from '../features/stockTransfer/pages/TransferRequestPage.jsx';
import TransferDetailsPage from '../features/stockTransfer/pages/TransferDetailsPage.jsx';
import StockTransfersPage from '../features/stockTransfer/pages/StockTransfersPage.jsx';

import PermissionRoute from './PermissionRoute.jsx';
import ProtectedRoute from './ProtectedRoute';

function protectPage(route) {
    if (['/manager', '/data-operator'].includes(route.path) || route.path.endsWith('/profile') || route.path.includes('/products')) return route;
    return { ...route, element: <PermissionRoute path={route.path}>{route.element}</PermissionRoute> };
}

function moduleRoutes(base) {
    return [
        { path: `${base}/person-corrections`, element: <CorrectionsPage /> },
        { path: `${base}/payments`, element: <FinancePage /> },
        { path: `${base}/payments/:id`, element: <FinancePage /> },
        { path: `${base}/cash-handovers`, element: <FinancePage cash /> },
        { path: `${base}/cash-handovers/:id`, element: <FinancePage cash /> },
        { path: `${base}/sales`, element: <SalesPage /> },
        { path: `${base}/sales/:id`, element: <SalesPage /> },
        ...(base === '/manager' ? [{ path: '/manager/recovery', element: <SalesPage recovery /> }] : []),
        { path: `${base}/sale-drafts`, element: <SaleDraftsPage /> },
        { path: `${base}/sale-drafts/new`, element: <SaleDraftEditorPage /> },
        { path: `${base}/sale-drafts/:id/edit`, element: <SaleDraftEditorPage /> },
        { path: `${base}/sale-drafts/:id/commercial`, element: <CommercialDraftPage /> },
        { path: `${base}/sale-drafts/:id`, element: <SaleDraftDetailsPage /> },
        { path: `${base}/customers`, element: <PersonsPage relationship="customer" /> },
        { path: `${base}/customers/:id`, element: <CustomerDetailsPage /> },
        { path: `${base}/guarantors`, element: <PersonsPage relationship="guarantor" /> },
        { path: `${base}/persons`, element: <PersonsPage /> },
        { path: `${base}/persons/:id`, element: <PersonDetailsPage /> },
        { path: `${base}/vendors`, element: <VendorsPage /> },
        { path: `${base}/vendors/register`, element: base === '/manager' ? <VendorFormPage /> : <Navigate to={`${base}/vendors`} replace /> },
        { path: `${base}/vendors/:id`, element: <VendorDetailsPage /> },
        { path: `${base}/vendors/:id/edit`, element: base === '/manager' ? <VendorFormPage /> : <Navigate to={`${base}/vendors`} replace /> },
        { path: `${base}/purchases`, element: <PurchasesPage /> },
        { path: `${base}/purchases/new`, element: <NewPurchasePage /> },
        { path: `${base}/purchases/:id/edit`, element: <NewPurchasePage /> },
        { path: `${base}/purchases/:id`, element: <PurchaseDetailsPage /> },
        { path: `${base}/vendor-payments/new`, element: <RecordPaymentPage /> },
        { path: `${base}/vendor-payments/:id/edit`, element: <RecordPaymentPage /> },
        { path: `${base}/vendor-payments/:id/allocate`, element: <RecordPaymentPage allocate /> },
        { path: `${base}/vendor-payments/:id`, element: <PaymentDetailsPage /> },
        { path: `${base}/vendor-payments`, element: <VendorPaymentsPage /> },
        { path: `${base}/purchase-returns/new`, element: <CreateReturnPage /> },
        { path: `${base}/purchase-returns/:id/edit`, element: <CreateReturnPage /> },
        { path: `${base}/purchase-returns/:id`, element: <ReturnDetailsPage /> },
        { path: `${base}/purchase-returns`, element: <PurchaseReturnsPage /> },
        { path: `${base}/stock-overview`, element: <StockOverviewPage /> },
        { path: `${base}/stock-overview/units/:unitId`, element: <StockDetailsPage /> },
        { path: `${base}/stock-overview/:stockId`, element: <StockDetailsPage /> },
        ...(base === '/manager' ? [
            { path: `${base}/stock-transfers/new`, element: <TransferRequestPage /> },
            { path: `${base}/stock-transfers/:id`, element: <TransferDetailsPage /> },
            { path: `${base}/stock-transfers`, element: <StockTransfersPage /> },
        ] : []),
    ];
}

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
            ...moduleRoutes('/manager'),
            {
                path: '/manager',
                element: <ManagerDashboard />,
            },
            {
                path: '/manager/profile',
                element: <ProfilePage />,
            },
            {
                path: '/manager/stock-transfer-approvals',
                element: <StockTransfersPage approvals />,
            },
            {
                path: '/manager/stock-transfer-approvals/:id',
                element: <TransferDetailsPage approvals />,
            },
            {
                path: '/manager/purchase-return-approvals',
                element: <PurchaseReturnsPage approvals />,
            },
            {
                path: '/manager/purchase-return-approvals/:id',
                element: <ReturnDetailsPage approvals />,
            },
            {
                path: '/manager/vendor-payment-approvals',
                element: <VendorPaymentsPage approvals />,
            },
            {
                path: '/manager/vendor-payment-approvals/:id',
                element: <PaymentDetailsPage approvals />,
            },
            {
                path: '/manager/purchase-approvals',
                element: <PurchaseApprovalsPage />,
            },
            {
                path: '/manager/purchase-approvals/:id',
                element: <PurchaseReviewPage />,
            },
            {
                path: '/manager/approvals',
                element: <ApprovalsPage />,
            },
            {
                path: '/manager/approvals/plans',
                element: <PlanApprovalsPage />,
            },
            {
                path: '/manager/products',
                element: <ProductAccess required={['product:view']} page={ProductListPage} />,
            },
            {
                path: '/manager/products/add',
                element: <ProductAccess required={['product:create']} page={AddProductPage} />,
            },
            {
                path: '/manager/products/:id',
                element: <ProductAccess required={['product:view']} page={ViewProductPage} />,
            },
            {
                path: '/manager/products/:id/edit',
                element: <ProductAccess required={['product:view', 'product:update']} page={EditProductPage} />,
            },
        ].map(protectPage),
    },
    {
        element: (
            <ProtectedRoute
                allowedAccountTypes={['tenant_user']}
            />
        ),
        children: [
            ...moduleRoutes('/data-operator'),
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
                element: <ProductAccess required={['product:view']} page={ProductListPage} />,
            },
            {
                path: '/data-operator/products/add',
                element: <ProductAccess required={['product:create']} page={AddProductPage} />,
            },
            {
                path: '/data-operator/products/:id',
                element: <ProductAccess required={['product:view']} page={ViewProductPage} />,
            },
            {
                path: '/data-operator/products/:id/edit',
                element: <ProductAccess required={['product:view', 'product:update']} page={EditProductPage} />,
            },
        ].map(protectPage),
    },
    {
        path: '*',
        element: <UnknownRoute />,
    },
]);

export default router;