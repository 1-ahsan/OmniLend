export default function FinancialFields({ values }) {
    return (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 wrap-anywhere sm:grid-cols-3 xl:grid-cols-4">
            {Object.entries(values).map(([label, value]) => (
                <div key={label}>
                    <dt className="text-gray-500">{label}</dt>
                    <dd className="whitespace-pre-line text-gray-900">{value ?? 'Unavailable'}</dd>
                </div>
            ))}
        </dl>
    );
}
