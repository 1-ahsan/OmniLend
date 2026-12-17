import React, { useState, useMemo } from 'react';
import { CreditCard, Search, Calendar, DollarSign, CheckCircle2, AlertCircle } from 'lucide-react';
import { Badge } from '../../components/common/badge';
import { Button } from '../../components/common/button';
import { Modal } from '../../components/common/modal';
import { Input } from '../../components/common/input';

const getExtendedDueDate = (currentDue) => {
  const base = currentDue && new Date(currentDue) > new Date() ? new Date(currentDue) : new Date();
  base.setDate(base.getDate() + 30);
  return base.toISOString().split('T')[0];
};

export const BillingView = ({
  tenants = [],
  onRecordPayment,
  showToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');

  const [payingTenant, setPayingTenant] = useState(null);
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    paymentDate: new Date().toISOString().split('T')[0],
    newDueDate: '',
  });
  const [paymentError, setPaymentError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const totalMRR = useMemo(() => {
    return tenants.reduce((sum, t) => sum + (Number(t.billing?.monthlyAmount) || 0), 0);
  }, [tenants]);

  const overdueAmount = useMemo(() => {
    return tenants
      .filter((t) => t.billing?.paymentStatus === 'Overdue')
      .reduce((sum, t) => sum + (Number(t.billing?.monthlyAmount) || 0), 0);
  }, [tenants]);

  const paidCount = tenants.filter((t) => t.billing?.paymentStatus === 'Paid').length;
  const overdueCount = tenants.filter((t) => t.billing?.paymentStatus === 'Overdue').length;

  const query = searchQuery.trim().toLowerCase();
  const filteredTenants = useMemo(() => {
    return tenants.filter((t) => {
      const matchesSearch =
        String(t.name ?? '').toLowerCase().includes(query) ||
        String(t.ownerName ?? '').toLowerCase().includes(query) ||
        String(t.id).toLowerCase().includes(query);

      if (!matchesSearch) return false;

      if (filterStatus === 'all') return true;
      return t.billing?.paymentStatus?.toLowerCase() === filterStatus.toLowerCase();
    });
  }, [tenants, query, filterStatus]);

  const openPaymentModal = (tenant) => {
    setPayingTenant(tenant);
    setPaymentForm({
      amount: String(tenant.billing?.monthlyAmount || 48000),
      paymentDate: new Date().toISOString().split('T')[0],
      newDueDate: getExtendedDueDate(tenant.billing?.dueDate),
    });
    setPaymentError('');
  };

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!payingTenant) return;

    const amountNum = Number(paymentForm.amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setPaymentError('Payment amount must be greater than zero.');
      return;
    }
    if (!paymentForm.newDueDate) {
      setPaymentError('Next due date is required.');
      return;
    }

    setIsSubmitting(true);
    setPaymentError('');
    try {
      await onRecordPayment(payingTenant.id, {
        amount: amountNum,
        paymentDate: paymentForm.paymentDate,
        newDueDate: paymentForm.newDueDate,
      });
      showToast(`Subscription payment recorded for "${payingTenant.name}".`);
      setPayingTenant(null);
    } catch (err) {
      setPaymentError(err.message || 'Failed to update tenant payment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner: Financial Overview */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-brand-950 rounded-2xl p-6 text-white shadow-lg border border-slate-800 space-y-6">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-brand-500/20 text-brand-300 border border-brand-500/30">
                Billing & Receivables
              </span>
            </div>
            <h2 className="font-space text-xl sm:text-2xl font-bold text-white tracking-tight mt-1">
              Recurring Revenue & Subscription Renewals
            </h2>
          </div>
        </div>

        {/* Financial KPI Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-slate-800/50 p-4 rounded-xl border border-slate-700/60">
            <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
              Total Monthly Volume (MRR)
            </span>
            <p className="font-space font-bold text-2xl text-white mt-1">
              PKR {totalMRR.toLocaleString()}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Across all {tenants.length} registered licenses
            </p>
          </div>

          <div className="bg-slate-800/50 p-4 rounded-xl border border-slate-700/60">
            <span className="text-[11px] font-medium text-amber-300/80 uppercase tracking-wider">
              Overdue Receivables
            </span>
            <p className="font-space font-bold text-2xl text-amber-400 mt-1">
              PKR {overdueAmount.toLocaleString()}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">
              {overdueCount} tenant accounts past due date
            </p>
          </div>

          <div className="bg-slate-800/50 p-4 rounded-xl border border-slate-700/60">
            <span className="text-[11px] font-medium text-emerald-300/80 uppercase tracking-wider">
              Subscription Health
            </span>
            <p className="font-space font-bold text-2xl text-emerald-400 mt-1">
              {paidCount} / {tenants.length} Current
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Based on subscription due dates
            </p>
          </div>
        </div>
      </div>

      {/* Billing Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search billing records by tenant name or ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 text-xs sm:text-sm rounded-xl pl-10 pr-4 py-2.5 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-brand-600 focus:bg-white transition-all"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto">
            {['all', 'paid', 'overdue'].map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setFilterStatus(status)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize transition-all ${filterStatus === status
                    ? 'bg-brand-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-3 px-5">Tenant Organization</th>
                <th className="py-3 px-4">Tier</th>
                <th className="py-3 px-4">Monthly Amount</th>
                <th className="py-3 px-4">Due Date</th>
                <th className="py-3 px-4">Payment Status</th>
                <th className="py-3 px-5 text-right">Billing Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTenants.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <CreditCard className="h-8 w-8 mx-auto mb-2 text-slate-300" />
                    <p className="font-semibold text-slate-600">No invoices match your criteria</p>
                  </td>
                </tr>
              ) : (
                filteredTenants.map((t) => {
                  const isOverdue = t.billing?.paymentStatus === 'Overdue';

                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-4 px-5 whitespace-nowrap">
                        <div className="font-bold text-slate-900">{t.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                          {String(t.id).slice(0, 8)} • {t.ownerEmail}
                        </div>
                      </td>

                      <td className="py-4 px-4 whitespace-nowrap">
                        <Badge variant={t.plan}>{t.plan}</Badge>
                      </td>

                      <td className="py-4 px-4 whitespace-nowrap">
                        <span className="font-space font-bold text-slate-900 text-sm">
                          PKR {Number(t.billing?.monthlyAmount || 0).toLocaleString()}
                        </span>
                      </td>

                      <td className="py-4 px-4 whitespace-nowrap">
                        <span
                          className={`font-semibold ${isOverdue ? 'text-rose-600 font-bold' : 'text-slate-700'
                            }`}
                        >
                          {t.billing?.dueDate || 'N/A'}
                        </span>
                      </td>

                      <td className="py-4 px-4 whitespace-nowrap">
                        <Badge variant={t.billing?.paymentStatus}>
                          {t.billing?.paymentStatus}
                        </Badge>
                      </td>

                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openPaymentModal(t)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 transition-colors"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Record Payment
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500">
          <span>
            Displaying <strong className="text-slate-800">{filteredTenants.length}</strong> billing accounts
          </span>
        </div>
      </div>

      {/* Record Payment Modal */}
      <Modal
        isOpen={!!payingTenant}
        onClose={() => setPayingTenant(null)}
        title="Record Subscription Payment"
        subtitle={payingTenant ? `Extend subscription due date for ${payingTenant.name}` : ''}
        maxWidth="max-w-md"
      >
        <form onSubmit={handlePaymentSubmit} className="space-y-4 text-xs">
          {paymentError && (
            <div className="flex items-start gap-2 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800">
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{paymentError}</span>
            </div>
          )}

          <Input
            id="amount"
            type="number"
            label="Amount Received (PKR)"
            value={paymentForm.amount}
            onChange={(e) => setPaymentForm((p) => ({ ...p, amount: e.target.value }))}
            startIcon={DollarSign}
            required
          />

          <Input
            id="paymentDate"
            type="date"
            label="Payment Date"
            value={paymentForm.paymentDate}
            onChange={(e) => setPaymentForm((p) => ({ ...p, paymentDate: e.target.value }))}
            startIcon={Calendar}
            required
          />

          <Input
            id="newDueDate"
            type="date"
            label="Next Subscription Due Date"
            value={paymentForm.newDueDate}
            onChange={(e) => setPaymentForm((p) => ({ ...p, newDueDate: e.target.value }))}
            startIcon={Calendar}
            required
          />

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setPayingTenant(null)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              Save Payment
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
