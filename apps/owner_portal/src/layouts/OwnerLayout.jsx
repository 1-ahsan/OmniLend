import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { LogOut, Menu, X } from 'lucide-react'
import { navigation } from '../app/navigation'

export default function OwnerLayout({ user, logout }) {
  const location = useLocation()
  const [menuKey, setMenuKey] = useState(null)
  const open = menuKey === location.key
  const ToggleIcon = open ? X : Menu

  return (
    <div className="min-h-dvh md:flex">
      <aside className="bg-slate-900 p-5 text-white md:sticky md:top-0 md:h-dvh md:w-64 md:shrink-0 md:overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="text-xl font-bold">Omni<span className="text-teal-400">Lend</span></div>
          <button className="p-1 md:hidden" aria-label="Toggle navigation" aria-expanded={open}
            aria-controls="sidebar" onClick={() => setMenuKey(open ? null : location.key)}>
            <ToggleIcon />
          </button>
        </div>
        <nav id="sidebar" className={open ? 'block' : 'hidden md:block'}>
          {navigation.map(({ title, items }) => (
            <div key={title} className="mt-6 space-y-1">
              <h2 className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h2>
              {items.map(({ path, label, icon: Icon }) => (
                <NavLink key={path} to={path} onClick={() => setMenuKey(null)}
                  className={({ isActive }) => 'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ' +
                    (isActive ? 'bg-teal-700 text-white' : 'text-slate-200 hover:bg-slate-700')}>
                  <Icon size={18} className="shrink-0" />{label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4 text-sm">
          <div className="min-w-0"><strong>Tenant owner</strong>
            <p className="wrap-anywhere text-slate-600">{user.email}</p>
          </div>
          <button className="flex shrink-0 items-center gap-2 hover:text-red-700" onClick={logout}>
            <LogOut size={17} /> Sign out
          </button>
        </header>
        <main className="p-6"><Outlet context={user} /></main>
      </div>
    </div>
  )
}
