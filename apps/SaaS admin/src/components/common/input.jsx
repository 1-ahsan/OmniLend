import React from 'react';

export const Input = ({
  id,
  label,
  type = 'text',
  placeholder = '',
  value,
  onChange,
  error = undefined,
  helperText = undefined,
  disabled = false,
  required = false,
  startIcon: StartIcon,
  endIcon: EndIcon = undefined,
  onEndIconClick = undefined,
  className = '',
  ...props
}) => {
  return (
    <div className="space-y-1.5 w-full">
      {label && (
        <label htmlFor={id} className="block text-xs font-semibold text-slate-700">
          {label}
          {required && <span className="text-rose-500 ml-0.5">*</span>}
        </label>
      )}

      <div className="relative rounded-xl shadow-xs">
        {StartIcon && (
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
            <StartIcon className="h-4 w-4" />
          </div>
        )}

        <input
          id={id}
          type={type}
          disabled={disabled}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          className={`block w-full text-xs sm:text-sm bg-white rounded-xl border transition-all duration-150 focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-400 ${
            StartIcon ? 'pl-10' : 'pl-3.5'
          } ${EndIcon ? 'pr-10' : 'pr-3.5'} py-2.5 ${
            error
              ? 'border-rose-300 text-rose-900 placeholder-rose-300 focus:border-rose-500 focus:ring-rose-200'
              : 'border-slate-200 text-slate-800 placeholder-slate-400 focus:border-brand-600 focus:ring-brand-500/15'
          } ${className}`}
          {...props}
        />

        {EndIcon && (
          <button
            type="button"
            tabIndex={-1}
            onClick={onEndIconClick}
            disabled={disabled}
            className={`absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 transition-colors ${
              onEndIconClick ? 'cursor-pointer' : 'pointer-events-none'
            }`}
          >
            <EndIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      {error ? (
        <p className="text-xs text-rose-600 font-medium mt-1">{error}</p>
      ) : helperText ? (
        <p className="text-[11px] text-slate-400 mt-1">{helperText}</p>
      ) : null}
    </div>
  );
};
