import { useState, useSyncExternalStore } from 'react'
import { canOpenDirectory } from '../../auth/ownerRoutes'
import { snapshot, subscribe } from '../../auth/session'
import { canManageAttendance } from '../attendanceDraft'
import { canManageBonus } from '../bonusDraft'
import { canManageCapacity } from '../managerCapacity'
import { canManageSalary } from '../salaryPolicy'
import { canManageHolidays } from '../holiday'
import { Choice } from '../components/PolicyChoices'
import { Pressable, ScrollView, Text } from 'react-native'
import { router } from 'expo-router'
import { canManageSalePolicy } from '../services/salePolicies'
import { Percent, CalendarRange, Award, CalendarDays, ChevronRight, Clock, Users, Wallet } from 'lucide-react-native'

const policies = [
  ['Commercial Pricing', Percent, '/organization-policies/commercial-pricing',
    session => canManageSalePolicy(session, 'commercial-pricing'), '/organization-policies/commercial-pricing?create=1'],
  ['Installment Duration', CalendarRange, '/organization-policies/installment-duration',
    session => canManageSalePolicy(session, 'installment-duration'), '/organization-policies/installment-duration?create=1'],
  ['Salary Policies', Wallet, '/organization-policies/salary', canManageSalary, '/organization-policies/salary/create'],
  ['Manager Capacity Policies', Users, '/organization-policies/manager-limits', canManageCapacity, '/organization-policies/manager-limits?create=1'],
  ['Attendance Policies', Clock, '/organization-policies/attendance', canManageAttendance, '/organization-policies/attendance/configure'],
  ['Holidays', CalendarDays, '/organization-policies/holidays', canManageHolidays, '/organization-policies/add-holiday'],
  ['Automatic Bonuses', Award, '/organization-policies/automatic-bonuses', canManageBonus, '/organization-policies/automatic-bonuses'],
  ['Bonus Policies', Award, '/organization-policies/bonus', canManageBonus, '/organization-policies/configure-bonus'],
]

export default function OrganizationPolicies() {
  const [creating, setCreating] = useState(false)
  const { session } = useSyncExternalStore(subscribe, snapshot)
  const visible = policies.filter(([, , route]) => canOpenDirectory(session, route))
  const available = visible.filter(([, , , allowed]) => allowed(session))
  return (
    <ScrollView className="bg-slate-50" contentContainerStyle={{ padding: 20, gap: 12, paddingBottom: 48 }}>
      {!!available.length && <Choice selected={!creating} label={creating ? 'Cancel' : 'Create Policy'}
        onPress={() => setCreating(!creating)} />}
      {creating && <Text className="font-semibold text-slate-700">Choose a policy type</Text>}
      {(creating ? available : visible).map(([title, Icon, route, , create]) => (
        <Pressable key={route} accessibilityRole="button" onPress={() => {
          router.push(creating ? create : route)
          setCreating(false)
        }}
          className="flex-row items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 active:bg-teal-50">
          <Icon color="#0f766e" size={22} />
          <Text className="flex-1 text-lg font-semibold text-slate-900">{title}</Text>
          <ChevronRight color="#64748b" size={18} />
        </Pressable>
      ))}
    </ScrollView>
  )
}
