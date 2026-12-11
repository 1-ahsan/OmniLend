
import useDashboardOverview from "../hooks/useDashboardOverview.js";

import StatCard from "../components/StatCard.jsx";
import SubscriptionOverview from "../components/SubscriptionOverview.jsx";
import PackageDistribution from "../components/PackageDistribution.jsx";

export default function DashboardPage() {
    const { overview, loading, error, refresh } =
        useDashboardOverview();

    const statistics = [
        {
            title: "Total Tenants",
            value: overview?.totalTenants,
            description: "Total registered organizations",
            icon: "T",
            color: "blue",
        },
        {
            title: "Active Tenants",
            value: overview?.activeTenants,
            description: "Currently active organizations",
            icon: "A",
            color: "green",
        },
        {
            title: "Suspended Tenants",
            value: overview?.suspendedTenants,
            description: "Temporarily suspended organizations",
            icon: "S",
            color: "orange",
        },
        {
            title: "Cancelled Tenants",
            value: overview?.cancelledTenants,
            description: "Cancelled organizations",
            icon: "C",
            color: "red",
        },
    ];

    return (
        <div className="mx-auto max-w-7xl space-y-8">

            {/* Page heading */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-800">
                        Dashboard Overview
                    </h1>

                    <p className="mt-1 text-sm text-slate-500">
                        Monitor your platform's tenants and subscriptions.
                    </p>
                </div>

                <button
                    onClick={refresh}
                    disabled={loading}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                    <span>↻</span>
                    Refresh
                </button>
            </div>

            {/* Error state */}
            {error && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4">
                    <div>
                        <p className="font-medium text-red-700">
                            Unable to load dashboard
                        </p>

                        <p className="mt-1 text-sm text-red-600">
                            {error}
                        </p>
                    </div>

                    <button
                        onClick={refresh}
                        className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
                    >
                        Try Again
                    </button>
                </div>
            )}

            {/* Statistics */}
            <section>
                <div className="mb-4">
                    <h2 className="text-lg font-semibold text-slate-800">
                        Tenant Statistics
                    </h2>

                    <p className="text-sm text-slate-500">
                        Current platform registration status
                    </p>
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
                    {statistics.map((stat) => (
                        <StatCard
                            key={stat.title}
                            {...stat}
                            value={loading ? "—" : stat.value}
                        />
                    ))}
                </div>
            </section>

            {/* Subscription overview */}
            <section>
                {loading ? (
                    <div className="h-48 animate-pulse rounded-xl bg-slate-200" />
                ) : !error && (
                    <SubscriptionOverview overview={overview} />
                )}
            </section>

            {/* Package distribution */}
            <section>
                {loading ? (
                    <div className="h-64 animate-pulse rounded-xl bg-slate-200" />
                ) : !error && (
                    <PackageDistribution
                        packages={overview?.packageDistribution || []}
                    />
                )}
            </section>

        </div>
    );
}
