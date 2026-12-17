import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="w-10 h-10 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin mb-3" />
        <p className="text-xs text-slate-500 font-medium">Validating security credentials...</p>
      </div>
    );
  }

  if (!isAuthenticated || user?.accountType !== 'platform_admin') {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
};
