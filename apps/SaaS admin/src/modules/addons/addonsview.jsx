import React, { useState, useMemo } from 'react';
import {
  Layers,
  Search,
  Sparkles,
  Lock,
  TrendingUp,
} from 'lucide-react';
import { Badge } from '../../components/common/badge';

export const AddonsView = ({
  tenants = [],
  addons = [],
  onToggleAddon,
  showToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlanFilter, setSelectedPlanFilter] = useState('all');

  const addonIcons = {
    aiPredictor: Sparkles,
    mdmLock: Lock,
    financialAnalytics: TrendingUp,
  };

  const filteredTenants = useMemo(() => {
    return tenants.filter((t) => {
      const matchesSearch =
        t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(t.id).toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.ownerEmail.toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      if (selectedPlanFilter === 'all') return true;
      return t.plan.toLowerCase() === selectedPlanFilter.toLowerCase();
    });
  }, [tenants, searchQuery, selectedPlanFilter]);

  const handleToggle = async (tenant, addon) => {
    const isCurrentlyOn = !!tenant.addons?.[addon.key];
    try {
      await onToggleAddon(tenant, addon.key);
      showToast(
        `${addon.name} ${!isCurrentlyOn ? 'enabled' : 'disabled'} for ${tenant.name}.`
      );
    } catch (err) {
      showToast(err.message || 'Failed to update add-on.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Overview Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Microservice Provisioning</span>
            </div>
            <h2 className="font-space text-lg sm:text-xl font-bold text-slate-900 tracking-tight mt-1">
              Tenant Add-on API
            </h2>

          </div>
        </div>

        {/* Modules Legend Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
          {addons.map((mod) => {
            const Icon = addonIcons[mod.key] || Layers;
            return (
              <div
                key={mod.key}
                className="p-3 bg-slate-50/80 rounded-xl border border-slate-200 text-xs space-y-1.5"
              >
                <div className="flex items-center gap-2 text-brand-600 font-bold">
                  <Icon className="h-4 w-4" />
                  <span className="font-space font-semibold text-slate-900 text-xs">
                    {mod.shortName || mod.name}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 leading-relaxed line-clamp-2">
                  {mod.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Matrix Grid Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search tenants in API grid..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 text-xs sm:text-sm rounded-xl pl-10 pr-4 py-2.5 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-brand-600 focus:bg-white transition-all"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-400">Filter Tier:</span>
            {['all', 'Premium', 'Standard', 'Basic'].map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setSelectedPlanFilter(tier)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize transition-all ${selectedPlanFilter === tier
                    ? 'bg-brand-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
              >
                {tier}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-3 px-5 min-w-[220px]">Tenant Organization</th>
                <th className="py-3 px-3 text-center">Plan</th>
                {addons.map((mod) => {
                  const Icon = addonIcons[mod.key] || Layers;
                  return (
                    <th key={mod.key} className="py-3 px-4 text-center min-w-[130px]">
                      <div className="flex flex-col items-center gap-1">
                        <Icon className="h-4 w-4 text-brand-600" />
                        <span className="text-slate-800 font-bold">{mod.shortName || mod.name}</span>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTenants.length === 0 ? (
                <tr>
                  <td colSpan={addons.length + 2} className="py-12 text-center text-slate-400">
                    <Layers className="h-8 w-8 mx-auto mb-2 text-slate-300" />
                    <p className="font-semibold text-slate-600">No organizations found</p>
                  </td>
                </tr>
              ) : (
                filteredTenants.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-5 whitespace-nowrap">
                      <div className="font-bold text-slate-900">{t.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {String(t.id).slice(0, 8)} • {t.subdomain}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 text-center whitespace-nowrap">
                      <Badge variant={t.plan} size="sm">
                        {t.plan}
                      </Badge>
                    </td>

                    {addons.map((mod) => {
                      const isEnabled = !!t.addons?.[mod.key];
                      return (
                        <td
                          key={mod.key}
                          className="py-3.5 px-4 text-center whitespace-nowrap"
                        >
                          <div className="flex flex-col items-center justify-center gap-1">
                            <label className="relative inline-flex items-center cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={isEnabled}
                                onChange={() => handleToggle(t, mod)}
                                className="sr-only peer"
                              />
                              <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-600"></div>
                            </label>

                            <span
                              className={`text-[9px] font-bold ${isEnabled ? 'text-brand-600' : 'text-slate-400'
                                }`}
                            >
                              {isEnabled ? 'ON' : 'OFF'}
                            </span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500">
          <span>
            Managing <strong className="text-slate-800">{filteredTenants.length}</strong> organizations across{' '}
            <strong className="text-slate-800">{addons.length}</strong> microservice integrations
          </span>
        </div>
      </div>
    </div>
  );
};
