import { canOpenDirectory } from '../src/modules/auth/ownerRoutes'
import { permitted } from '../src/modules/procurement/service'
import { canViewVendor } from '../src/modules/vendors/services/vendorService'
import { canViewTransfers } from '../src/modules/inventory/services/transferService'
import '../global.css'
import { canReadNotifications } from '../src/modules/notifications/services/notificationService'
import { canViewInventory } from '../src/modules/inventory/services/inventoryService'
import { useEffect, useSyncExternalStore } from 'react'
import { ActivityIndicator, AppState, View } from 'react-native'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { checkExpiry, restoreSession, snapshot, subscribe } from '../src/modules/auth/session'

export default function RootLayout() {
  const { ready, session } = useSyncExternalStore(subscribe, snapshot)
  useEffect(() => { restoreSession() }, [])
  useEffect(() => {
    if (!session) return
    let timer
    function schedule() {
      clearTimeout(timer)
      checkExpiry()
      const left = session.expiresAt - Date.now()
      if (left > 0) timer = setTimeout(schedule, Math.min(left, 2147483647))
    }
    schedule()
    const listener = AppState.addEventListener('change', schedule)
    return () => {
      listener.remove()
      clearTimeout(timer)
    }
  }, [session])

  if (!ready) return (
    <View className="flex-1 items-center justify-center bg-slate-50">
      <ActivityIndicator size="large" color="#0f766e" accessibilityLabel="Restoring session" />
    </View>
  )
  const signedIn = !!session && !session.mustChangePassword
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Protected guard={canOpenDirectory(session, '/branches')}>
            <Stack.Screen name="branches/index" options={{ headerShown: true, title: 'Branches', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="branches/create" options={{ headerShown: true, title: 'Create branch', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="branches/edit" options={{ headerShown: true, title: 'Edit branch', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="branches/[id]" options={{ headerShown: true, title: 'Branch details', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/managers')}>
            <Stack.Screen name="managers/index" options={{ headerShown: true, title: 'Managers', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="managers/create" options={{ headerShown: true, title: 'Create manager', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="managers/edit" options={{ headerShown: true, title: 'Edit manager', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="managers/[id]" options={{ headerShown: true, title: 'Manager details', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/designations')}>
            <Stack.Screen name="designations/index" options={{ headerShown: true, title: 'Designations', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="designations/create" options={{ headerShown: true, title: 'Create designation', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="designations/edit" options={{ headerShown: true, title: 'Edit designation', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="designations/[id]" options={{ headerShown: true, title: 'Designation details', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/employees')}>
            <Stack.Screen name="employees/index" options={{ headerShown: true, title: 'Employees', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="employees/create" options={{ headerShown: true, title: 'Create employee', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="employees/edit" options={{ headerShown: true, title: 'Edit employee', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/employees/salary-history')}>
            <Stack.Screen name="employees/salary-history" options={{ headerShown: true, title: 'Salary History', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/employees')}>
            <Stack.Screen name="employees/[id]" options={{ headerShown: true, title: 'Employee details', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/organization-policies/index')}>
            <Stack.Screen name="organization-policies/index" options={{ headerShown: true, title: "Organization Policies", headerTintColor: "#0f766e" }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/organization-policies/commercial-pricing')}>
            <Stack.Screen name="organization-policies/commercial-pricing" options={{ headerShown: true, title: "Commercial Pricing", headerTintColor: "#0f766e" }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/organization-policies/installment-duration')}>
            <Stack.Screen name="organization-policies/installment-duration" options={{ headerShown: true, title: "Installment Duration", headerTintColor: "#0f766e" }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/organization-policies/manager-limits')}>
            <Stack.Screen name="organization-policies/manager-limits" options={{ headerShown: true, title: "Manager Capacity Policies", headerTintColor: "#0f766e" }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/account-settings')}>
            <Stack.Screen name="account-settings" options={{ headerShown: true, title: 'Account settings', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/sale-drafts')}>
            <Stack.Screen name="sale-drafts/index" options={{ headerShown: true, title: 'Sale drafts', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/sale-drafts/detail')}>
            <Stack.Screen name="sale-drafts/[id]" options={{ headerShown: true, title: 'Draft details', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/finance')}>
            <Stack.Screen name="finance" options={{ headerShown: true, title: 'Sales, collections & cash', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/catalog')}>
            <Stack.Screen name="catalog" options={{ headerShown: true, title: 'Products & installment plans', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/compensation')}>
            <Stack.Screen name="compensation" options={{ headerShown: true, title: 'Monthly salary', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/organization-policies/automatic-bonuses')}>
            <Stack.Screen name="organization-policies/automatic-bonuses" options={{ headerShown: true, title: 'Automatic bonuses', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/organization-policies/bonus')}>
            <Stack.Screen name="organization-policies/configure-bonus" options={{ headerShown: true, title: "Configure Bonus Policy", headerTintColor: "#0f766e" }} />
            <Stack.Screen name="organization-policies/bonus" options={{ headerShown: true, title: "Bonus Policies", headerTintColor: "#0f766e" }} />
            <Stack.Screen name="organization-policies/bonus-details" options={{ headerShown: true, title: "Bonus policy details", headerTintColor: "#0f766e" }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/organization-policies/holidays')}>
            <Stack.Screen name="organization-policies/holidays" options={{ headerShown: true, title: "Holidays", headerTintColor: "#0f766e" }} />
            <Stack.Screen name="organization-policies/holiday-details" options={{ headerShown: true, title: "Holiday details", headerTintColor: "#0f766e" }} />
            <Stack.Screen name="organization-policies/add-holiday" options={{ headerShown: true, title: "Add Holiday", headerTintColor: "#0f766e" }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/organization-policies/attendance')}>
            <Stack.Screen name="organization-policies/attendance/index" options={{ headerShown: true, title: "Attendance Policies", headerTintColor: "#0f766e" }} />
            <Stack.Screen name="organization-policies/attendance/configure" options={{ headerShown: true, title: "Configure Attendance Policy", headerTintColor: "#0f766e" }} />
            <Stack.Screen name="organization-policies/attendance/[id]" options={{ headerShown: true, title: "Attendance policy details", headerTintColor: "#0f766e" }} />
          </Stack.Protected>
          <Stack.Protected guard={canOpenDirectory(session, '/organization-policies/salary')}>
            <Stack.Screen name="organization-policies/salary/index" options={{ headerShown: true, title: "Salary Policies", headerTintColor: "#0f766e" }} />
            <Stack.Screen name="organization-policies/salary/create" options={{ headerShown: true, title: "Configure salary policy", headerTintColor: "#0f766e" }} />
            <Stack.Screen name="organization-policies/salary/[id]" options={{ headerShown: true, title: "Salary policy details", headerTintColor: "#0f766e" }} />
          </Stack.Protected>
          <Stack.Protected guard={permitted(session, 'purchase-returns')}>
            <Stack.Screen name="purchase-returns/index" options={{ headerShown: true, title: 'Purchase Returns', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="purchase-returns/[id]" options={{ headerShown: true, title: 'Return details', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={permitted(session, 'purchases')}>
            <Stack.Screen name="purchases/index" options={{ headerShown: true, title: 'Purchases', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="purchases/[id]" options={{ headerShown: true, title: 'Purchase details', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={permitted(session, 'vendor-payments')}>
            <Stack.Screen name="vendor-payments/index" options={{ headerShown: true, title: 'Vendor Payments', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="vendor-payments/[id]" options={{ headerShown: true, title: 'Payment details', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canViewVendor(session)}>
            <Stack.Screen name="vendors/index" options={{ headerShown: true, title: 'Vendors', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="vendors/[id]" options={{ headerShown: true, title: 'Vendor details', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canViewVendor(session, 'balance')}>
            <Stack.Screen name="vendors/balance" options={{ headerShown: true, title: 'Financial overview', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canViewVendor(session, 'ledger')}>
            <Stack.Screen name="vendors/ledger" options={{ headerShown: true, title: 'Vendor ledger', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canViewVendor(session, 'advances')}>
            <Stack.Screen name="vendors/advances" options={{ headerShown: true, title: 'Advances', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canViewVendor(session, 'outstanding-purchases')}>
            <Stack.Screen name="vendors/outstanding-purchases" options={{ headerShown: true, title: 'Outstanding purchases', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canViewTransfers(session)}>
            <Stack.Screen name="inventory/transfers/index" options={{ headerShown: true, title: 'Stock transfers', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="inventory/transfers/[id]" options={{ headerShown: true, title: 'Transfer details', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canViewInventory(session)}>
            <Stack.Screen name="inventory/index" options={{ headerShown: true, title: 'Inventory', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="inventory/units/index" options={{ headerShown: true, title: 'Stock units', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="inventory/units/[id]" options={{ headerShown: true, title: 'Unit details', headerTintColor: '#0f766e' }} />
            <Stack.Screen name="inventory/movements" options={{ headerShown: true, title: 'Stock movements', headerTintColor: '#0f766e' }} />
          </Stack.Protected>
          <Stack.Protected guard={canReadNotifications(session)}>
            <Stack.Screen name="notifications" options={{ headerShown: true, title: "Notifications", headerTintColor: "#0f766e" }} />
          </Stack.Protected>
          <Stack.Screen name="module" options={{ headerShown: true, title: 'Owner Portal', headerTintColor: '#0f766e' }} />
        </Stack.Protected>
      </Stack>
    </>
  )
}
