
import {
  Activity,
  Building2,
  ShieldCheck,
  Users,
} from 'lucide-react'

function App() {
  const stats = [
    {
      title: 'Total Tenants',
      value: '0',
      description: 'Registered businesses',
      icon: Building2,
    },
    {
      title: 'Active Tenants',
      value: '0',
      description: 'Currently operational',
      icon: Activity,
    },
    {
      title: 'Total Users',
      value: '0',
      description: 'Across all tenants',
      icon: Users,
    },
    {
      title: 'Platform Status',
      value: 'Online',
      description: 'System operational',
      icon: ShieldCheck,
    },
  ]

  return (
    <div className="min-h-screen bg-background p-6 md:p-10">

      {/* Header */}
      <header className="mb-10">
        <p className="mb-2 text-sm font-medium text-brand-600">
          OMNILEND / SUPER ADMIN
        </p>

        <h1 className="text-3xl font-bold tracking-tight text-text-primary">
          Welcome to OmniLend
        </h1>

        <p className="mt-2 text-text-secondary">
          Your centralized business management platform.
        </p>
      </header>

      {/* Statistics */}
      <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">

        {stats.map((stat) => {
          const Icon = stat.icon

          return (
            <div
              key={stat.title}
              className="rounded-xl border border-border bg-surface p-6 shadow-sm"
            >
              <div className="mb-5 flex items-center justify-between">

                <span className="text-sm font-medium text-text-secondary">
                  {stat.title}
                </span>

                <div className="rounded-lg bg-brand-50 p-3 text-brand-600">
                  <Icon size={21} />
                </div>

              </div>

              <h2 className="text-2xl font-bold text-text-primary">
                {stat.value}
              </h2>

              <p className="mt-2 text-sm text-text-secondary">
                {stat.description}
              </p>

            </div>
          )
        })}

      </section>

      {/* Getting Started */}
      <section className="mt-8 rounded-xl border border-border bg-surface p-7 shadow-sm">

        <h2 className="text-lg font-semibold text-text-primary">
          Platform initialized successfully
        </h2>

        <p className="mt-2 text-sm leading-6 text-text-secondary">
          The OmniLend frontend foundation is ready.
          We can now start developing the Super Admin dashboard
          and its management modules.
        </p>

        <button className="mt-5 rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-brand-700">
          Get Started
        </button>

      </section>

    </div>
  )
}

export default App
