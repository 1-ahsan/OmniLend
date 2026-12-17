import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  CreditCard,
  Layers,
  Menu,
  X,
  LogOut,
  Calendar,
} from 'lucide-react';
import { OmnilendLogo } from '../common/omnilendlogo';
import { useAuth } from '../../context/AuthContext';

export const DashboardLayout = ({
  activeSection,
  onSectionChange,
  children,
  stats,
}) => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    {
      id: 'tenants',
      label: 'Tenants',
      badge: stats?.totalRegistered ? `${stats.totalRegistered}` : undefined,
      icon: Building2,
    },
    {
      id: 'billing',
      label: 'Billing',
      badge: stats?.overdue ? `${stats.overdue} overdue` : undefined,
      icon: CreditCard,
    },
    {
      id: 'addons',
      label: 'Add-on APIs',
      icon: Layers,
    },
  ];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row font-sans">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        id="dashboard-sidebar"
        className={`${mobileMenuOpen ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-50 h-dvh w-56 max-w-full shrink-0 flex-col overflow-y-auto overscroll-y-contain border-r border-slate-800 bg-slate-900 text-slate-300 lg:sticky lg:bottom-auto lg:top-0 lg:z-30 lg:flex lg:w-52 lg:self-start`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-800 px-4 sm:h-20">
          <OmnilendLogo size="small" showSubtitle={false} inverted />
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-md p-2 text-slate-300 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Dashboard sections" className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-y-contain px-3 py-4">
          {navItems.map(({ id, label, badge, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={activeSection === id ? 'page' : undefined}
              onClick={() => {
                onSectionChange(id);
                setMobileMenuOpen(false);
              }}
              className={`flex min-h-11 w-full items-center gap-2.5 rounded-md border-l-2 px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-300 ${
                activeSection === id
                  ? 'border-brand-400 bg-brand-500/20 font-semibold text-white'
                  : 'border-transparent text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">{label}</span>
              {badge && (
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
                  id === 'billing' ? 'bg-amber-400/10 text-amber-200' : 'bg-white/10 text-slate-200'
                }`}>
                  {badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="shrink-0 space-y-2 border-t border-slate-800 px-3 py-3">
          <div className="flex items-center gap-2.5 px-2">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-slate-800 text-xs font-semibold text-slate-200" aria-hidden="true">
              {user?.email ? user.email.slice(0, 2).toUpperCase() : 'SA'}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white">Platform Admin</p>
              {user?.email && <p className="truncate text-xs text-slate-400" title={user.email}>{user.email}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex min-h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm text-slate-300 hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-300"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        {/* Top Header */}
        <header className="h-16 sm:h-20 bg-white border-b border-slate-200/80 px-4 sm:px-8 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation"
              aria-controls="dashboard-sidebar"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-brand-600 bg-brand-50 border border-brand-200 px-2 py-0.5 rounded-full">
                  SaaS Administration
                </span>
                <span className="text-slate-300 hidden sm:inline">•</span>
                <span className="text-xs font-semibold text-slate-500 hidden sm:inline">
                  Multi-Tenant Control Plane
                </span>
              </div>
              <h2 className="font-space text-lg sm:text-xl font-bold text-slate-900 tracking-tight capitalize mt-0.5">
                {activeSection === 'tenants'
                  ? 'Tenant Management'
                  : activeSection === 'billing'
                  ? 'Tenant Billing & Invoicing'
                  : 'Add-on API Entitlements'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <span className="font-medium">{todayFormatted}</span>
            </div>

            <div className="h-8 w-px bg-slate-200 hidden sm:block" />

            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-brand-600 text-white font-bold flex items-center justify-center text-xs shadow-sm shadow-brand-600/30">
                {user?.email ? user.email.slice(0, 2).toUpperCase() : 'SA'}
              </div>
              <div className="hidden sm:block text-left text-xs leading-tight">
                <p className="font-bold text-slate-900 truncate max-w-[160px]" title={user?.email}>
                  {user?.email || 'Super Admin'}
                </p>
                <p className="text-[10px] text-emerald-600 font-semibold flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live Platform
                </p>
              </div>
            </div>
          </div>
        </header>

        {/* Content Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
};
