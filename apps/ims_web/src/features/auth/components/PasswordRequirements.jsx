import { Check, Circle } from 'lucide-react';

export default function PasswordRequirements({ requirements }) {
    return (
        <ul className="space-y-2 text-sm">
            {requirements.map(([label, passed]) => {
                const Icon = passed ? Check : Circle;
                return (
                    <li
                        key={label}
                        className={`flex items-start gap-2 ${passed ? 'text-green-700' : 'text-slate-500'}`}
                    >
                        <Icon size={15} className="mt-0.5 shrink-0" />
                        <span className="sr-only">{passed ? 'Met' : 'Unmet'}</span>
                        {label}
                    </li>
                );
            })}
        </ul>
    );
}
