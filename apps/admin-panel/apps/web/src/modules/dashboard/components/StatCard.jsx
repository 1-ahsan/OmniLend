
export default function StatCard({
    title,
    value,
    description,
    icon,
    color = "blue",
}) {
    const colors = {
        blue: "bg-blue-50 text-blue-600",
        green: "bg-emerald-50 text-emerald-600",
        orange: "bg-orange-50 text-orange-600",
        red: "bg-red-50 text-red-600",
        purple: "bg-purple-50 text-purple-600",
    };

    return (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
            <div className="flex items-start justify-between">
                <div>
                    <p className="text-sm font-medium text-slate-500">
                        {title}
                    </p>

                    <h3 className="mt-3 text-3xl font-bold text-slate-800">
                        {value ?? 0}
                    </h3>
                </div>

                <div className={`flex h-11 w-11 items-center justify-center rounded-xl text-lg font-semibold ${colors[color]}`}>
                    {icon}
                </div>
            </div>

            <p className="mt-4 text-xs text-slate-400">
                {description}
            </p>
        </div>
    );
}
