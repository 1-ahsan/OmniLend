import React from 'react';
import { X, User, CreditCard, Layers, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Badge } from '../../components/common/badge';
import { Button } from '../../components/common/button';

export const TenantDetailsDrawer = ({
  tenant,
  isOpen,
  onClose,
  onSuspendRequest,
  onActivate,
  onDeleteRequest,
}) => {
  if (!isOpen || !tenant) return null;

  const isSuspended = tenant.status === 'Suspended';

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl border-l border-slate-200 flex flex-col">
          {/* Header */}
          <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
            <div className="min-w-0 pr-3">
              <span className="text-[10px] font-mono font-bold text-brand-600 bg-brand-50 px-2 py-0.5 rounded border border-brand-200 block truncate max-w-[260px]">
                {tenant.id}
              </span>
              <h3 className="font-space font-bold text-lg text-slate-900 tracking-tight mt-1 truncate">
                {tenant.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200/60 transition-colors shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 p-6 space-y-6 overflow-y-auto text-xs">
            {/* Status overview */}
            <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
              <div>
                <p className="text-slate-400 text-[11px]">Operational State</p>
                <div className="flex items-center gap-2 mt-1">
                  <Badge variant={tenant.status}>{tenant.status}</Badge>
                </div>
              </div>
              <div className="text-right">
                <p className="text-slate-400 text-[11px]">Subscription Tier</p>
                <p className="font-space font-bold text-slate-800 mt-1">{tenant.plan}</p>
              </div>
            </div>

            {/* Suspension Reason Banner */}
            {isSuspended && tenant.suspensionReason && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Suspension Reason</p>
                  <p className="text-rose-700 mt-0.5">{tenant.suspensionReason}</p>
                </div>
              </div>
            )}

            {/* Master Owner Info */}
            <div className="space-y-3">
              <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-brand-600" />
                Master Account & Owner
              </h4>
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-400">Full Name:</span>
                  <span className="font-semibold text-slate-900 text-right">{tenant.ownerName}</span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-400">Email Address:</span>
                  <span className="font-mono text-slate-700 text-right">{tenant.ownerEmail}</span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-400">Phone:</span>
                  <span className="font-mono text-slate-700 text-right">{tenant.ownerPhone || 'N/A'}</span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-400">CNIC:</span>
                  <span className="font-mono text-slate-700 text-right">{tenant.ownerCnic || 'N/A'}</span>
                </div>
                <div className="flex justify-between items-start gap-2">
                  <span className="text-slate-400 shrink-0">Head Office:</span>
                  <span className="text-slate-700 text-right">{tenant.headOfficeAddress || 'N/A'}</span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-400">Provisioned On:</span>
                  <span className="text-slate-700">{tenant.registeredAt || 'N/A'}</span>
                </div>
              </div>
            </div>

            {/* Billing Summary */}
            <div className="space-y-3">
              <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <CreditCard className="h-3.5 w-3.5 text-brand-600" />
                Billing Status
              </h4>
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Monthly License:</span>
                  <span className="font-space font-bold text-slate-900 text-sm">
                    PKR {Number(tenant.billing?.monthlyAmount || 0).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Payment Status:</span>
                  <Badge variant={tenant.billing?.paymentStatus}>
                    {tenant.billing?.paymentStatus}
                  </Badge>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Next Invoice Due:</span>
                  <span className="font-semibold text-slate-800">{tenant.billing?.dueDate || 'N/A'}</span>
                </div>
              </div>
            </div>

            {/* Addon APIs Entitlement */}
            <div className="space-y-3">
              <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-brand-600" />
                Active Add-on APIs
              </h4>
              <div className="grid grid-cols-1 gap-2">
                {Object.entries(tenant.addons || {}).map(([key, enabled]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200/80 bg-slate-50/50"
                  >
                    <span className="font-medium text-slate-700 capitalize">
                      {key.replace(/([A-Z])/g, ' $1')}
                    </span>
                    {enabled ? (
                      <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Enabled
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400 font-medium">Disabled</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="p-4 border-t border-slate-100 bg-slate-50 space-y-2">
            <div className="flex gap-2">
              {isSuspended ? (
                <Button
                  variant="success"
                  className="flex-1"
                  onClick={() => onActivate(tenant.id)}
                >
                  Activate Tenant
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  className="flex-1"
                  onClick={() => onSuspendRequest(tenant)}
                >
                  Suspend Tenant
                </Button>
              )}

              <Button
                variant="dangerOutline"
                onClick={() => onDeleteRequest(tenant)}
              >
                Delete
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
