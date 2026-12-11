
const packageColors = [
    "bg-blue-500",
    "bg-emerald-500",
    "bg-violet-500",
    "bg-orange-500",
    "bg-pink-500",
];

export default function PackageDistribution({ packages = [] }) {
    const total = packages.reduce(
        (sum, item) => sum + Number(item.count || 0),
        0
    );

    return (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-6">
                <h2 className="text-lg font-semibold text-slate-800">
                    Package Distribution
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                    Tenant distribution across subscription packages
                </p>
            </div>

            {packages.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">
                    No package data available.
                </p>
            ) : (
                <div className="space-y-5">
                    {packages.map((pkg, index) => {
                        const count = Number(pkg.count || 0);
                        const percentage = total > 0
                            ? (count / total) * 100
                            : 0;

                        return (
                            <div key={pkg.packageType}>
                                <div className="mb-2 flex items-center justify-between">
                                    <span className="text-sm font-medium capitalize text-slate-700">
                                        {pkg.packageType || "Unassigned"}
                                    </span>

                                    <span className="text-sm font-semibold text-slate-800">
                                        {count}
                                        <span className="ml-2 text-xs font-normal text-slate-400">
                                            ({percentage.toFixed(1)}%)
                                        </span>
                                    </span>
                                </div>

                                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                                    <div
                                        className={`h-full rounded-full transition-all duration-500 ${packageColors[index % packageColors.length]}`}
                                        style={{
                                            width: `${percentage}%`,
                                        }}
                                    />
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            <div className="mt-6 border-t border-slate-100 pt-4">
                <div className="flex justify-between text-sm">
                    <span className="text-slate-500">
                        Total tenants in packages
                    </span>

                    <span className="font-semibold text-slate-800">
                        {total}
                    </span>
                </div>
            </div>
        </div>
    );
}
