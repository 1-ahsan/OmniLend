import React from 'react';

export const OmnilendLogo = ({ size = 'default', showSubtitle = true, inverted = false }) => {
  const isLarge = size === 'large';
  const isSmall = size === 'small';

  const iconSizes = isLarge ? 'h-11 w-11' : isSmall ? 'h-7 w-7' : 'h-9 w-9';
  const titleSizes = isLarge ? 'text-2xl' : isSmall ? 'text-lg' : 'text-xl';

  return (
    <div className="flex items-center gap-3">
      {/* Brand Icon: Shield + Layered Vault Lines */}
      <div
        className={`${iconSizes} rounded-xl bg-gradient-to-br from-brand-600 to-blue-700 flex items-center justify-center text-white shadow-md shadow-brand-600/30 shrink-0`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-3/5 h-3/5"
        >
          {/* Shield base */}
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          {/* Embedded financial check / installment bar */}
          <path d="m9 12 2 2 4-4" />
        </svg>
      </div>

      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span
            className={`${titleSizes} font-space font-bold tracking-tight leading-none ${
              inverted ? 'text-white' : 'text-slate-900'
            }`}
          >
            Omnilend
          </span>
          <span className="px-1.5 py-0.5 rounded text-[10px] font-space font-extrabold tracking-wider bg-brand-600 text-white leading-none">
            IMS
          </span>
        </div>
        {showSubtitle && (
          <p
            className={`text-[11px] font-medium tracking-wide mt-0.5 ${
              inverted ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            SaaS Admin Control Plane
          </p>
        )}
      </div>
    </div>
  );
};
