
const subscriptionStats = [
    {
        title: "New This Month",
        key: "newThisMonth",
        description: "New tenant registrations",
        color: "text-blue-600",
        background: "bg-blue-50",
    },
    {
        title: "Expiring Soon",
        key: "expiringSoon",
        description: "Subscriptions expiring within 7 days",
        color: "text-orange-600",
        background: "bg-orange-50",
    },
    {
        title: "Expired Subscriptions",
        key: "expiredSubscriptions",
        description: "Active tenants with overdue subscriptions",
        color: "text-red-600",
        background: "bg-red-50",
    },
];

export default function SubscriptionOverview({ overview }) {
    return (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-6">
                <h2 className="text-lg font-semibold text-slate-800">
                    Subscription Overview
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                    Registration and subscription status
                </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {subscriptionStats.map((stat) => (
                    <div
                        key={stat.key}
                        className={`rounded-lg p-5 ${stat.background}`}
                    >
                        <p className="text-sm font-medium text-slate-600">
                            {stat.title}
                        </p>

                        <h3 className={`mt-3 text-3xl font-bold ${stat.color}`}>
                            {overview?.[stat.key] ?? 0}
                        </h3>

                        <p className="mt-2 text-xs text-slate-500">
                            {stat.description}
                        </p>
                    </div>
                ))}
            </div>
        </div>
    );
}
