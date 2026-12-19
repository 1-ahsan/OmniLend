import { Navigate, Outlet } from 'react-router-dom';

// export default function ProtectedRoute({ allowedAccountTypes }) {
//     const token = sessionStorage.getItem('accessToken');
//     const user = JSON.parse(sessionStorage.getItem('user') || 'null');

//     if (!token || !user) {
//         return <Navigate to="/login" replace />;
//     }

//     if (!allowedAccountTypes.includes(user.accountType)) {
//         return <Navigate to="/login" replace />;
//     }

//     return <Outlet />;
// }

export default function ProtectedRoute({ allowedAccountTypes }) {
    const token = sessionStorage.getItem('accessToken');
    const user = JSON.parse(sessionStorage.getItem('user') || 'null');

    console.log('Protected Route:', {
        tokenExists: !!token,
        user,
        allowedAccountTypes,
    });

    if (!token || !user) {
        return <Navigate to="/login" replace />;
    }

    if (!allowedAccountTypes.includes(user.accountType)) {
        return <Navigate to="/login" replace />;
    }

    return <Outlet />;
}