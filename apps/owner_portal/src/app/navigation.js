import {
  LayoutDashboard, Building2, UserCog, IdCard, Users, Wallet,
  Package, ScrollText, Settings,
} from 'lucide-react'

export const navigation = [
  { title: 'Overview', items: [
    { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  ] },
  { title: 'Organization', items: [
    { path: '/branches', label: 'Branches', icon: Building2 },
    { path: '/managers', label: 'Managers', icon: UserCog },
    { path: '/designations', label: 'Designations', icon: IdCard },
    { path: '/employees', label: 'Employees', icon: Users },
    { path: '/salary-bonuses', label: 'Salary & Bonuses', icon: Wallet },
  ] },
  { title: 'Catalog', items: [
    { path: '/products', label: 'Products & Installment Plans', icon: Package },
  ] },
  { title: 'Administration', items: [
    { path: '/audit-logs', label: 'Audit Logs', icon: ScrollText },
    { path: '/settings', label: 'Settings', icon: Settings },
  ] },
]
