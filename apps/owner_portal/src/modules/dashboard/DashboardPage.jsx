import { useOutletContext } from 'react-router'

export default function DashboardPage() {
  const user = useOutletContext()
  return (
    <>
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <section className="mt-6 max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="font-semibold">Tenant owner account</h2>
        <p className="mt-2 break-all text-sm text-slate-600">{user.email}</p>
        <p className="mt-1 break-all text-sm text-slate-600">Tenant ID · {user.tenantId}</p>
      </section>
    </>
  )
}
