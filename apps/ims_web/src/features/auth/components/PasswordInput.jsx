import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function PasswordInput({ id, label, value, onChange, disabled, autoComplete = 'new-password' }) {
    const [visible, setVisible] = useState(false);
    const Icon = visible ? EyeOff : Eye;

    return (
        <div>
            <label htmlFor={id} className="block text-sm font-medium text-slate-700 mb-2">
                {label}
            </label>
            <div className="relative">
                <input
                    id={id}
                    type={visible ? 'text' : 'password'}
                    autoComplete={autoComplete}
                    value={value}
                    onChange={event => onChange(event.target.value)}
                    disabled={disabled}
                    required
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 pr-12 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
                <button
                    type="button"
                    disabled={disabled}
                    aria-label={`${visible ? 'Hide' : 'Show'} ${label}`}
                    aria-pressed={visible}
                    onClick={() => setVisible(current => !current)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500"
                >
                    <Icon size={18} />
                </button>
            </div>
        </div>
    );
}
