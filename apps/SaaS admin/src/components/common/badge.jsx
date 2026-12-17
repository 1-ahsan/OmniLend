import React from 'react';

export const Badge = ({ children, variant = 'default', size = 'md', className = '' }) => {
  const variants = {
    active: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    suspended: 'bg-rose-50 text-rose-700 border-rose-200/80',
    cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
    trial: 'bg-sky-50 text-sky-700 border-sky-200/80',
    overdue: 'bg-amber-50 text-amber-700 border-amber-200/80',
    restricted: 'bg-purple-50 text-purple-700 border-purple-200/80',
    paid: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    pending: 'bg-amber-50 text-amber-700 border-amber-200/80',
    premium: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
    enterprise: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
    standard: 'bg-blue-50 text-brand-600 border-blue-200/80',
    growth: 'bg-blue-50 text-brand-600 border-blue-200/80',
    basic: 'bg-slate-100 text-slate-700 border-slate-200',
    starter: 'bg-slate-100 text-slate-700 border-slate-200',
    default: 'bg-slate-100 text-slate-600 border-slate-200',
  };

  const sizes = {
    sm: 'px-1.5 py-0.5 text-[10px]',
    md: 'px-2 py-0.5 text-xs',
    lg: 'px-2.5 py-1 text-xs',
  };

  const key = String(variant || 'default').toLowerCase();
  const selectedVariant = variants[key] || variants.default;
  const selectedSize = sizes[size] || sizes.md;

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold rounded-full border ${selectedVariant} ${selectedSize} ${className}`}
    >
      {key === 'active' && (
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
      )}
      {key === 'restricted' && (
        <span className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-pulse" />
      )}
      {key === 'overdue' && (
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
      )}
      {children}
    </span>
  );
};
