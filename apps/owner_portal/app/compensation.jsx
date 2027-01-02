import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ActivityIndicator, ScrollView, Text, TextInput, View } from 'react-native'
import { canOpenDirectory } from '../src/modules/auth/ownerRoutes'
import { router, usePreventRemove } from 'expo-router'
import LoadFeedback from '../src/components/LoadFeedback'
import { snapshot, subscribe } from '../src/modules/auth/session'
import { Choice } from '../src/modules/organizationPolicies/components/PolicyChoices'
import { employeePage, categories } from '../src/modules/employees/services/employeeService'
import { useDesignationResource } from '../src/modules/designations/useDesignations'
import { canSettle, previewSalary, salaryMessage, settleSalary } from '../src/modules/employees/services/monthlySalary'

function employees(key, signal) {
  const { page, search } = JSON.parse(key)
  return employeePage({ search }, page, signal)
}

function EmployeePicker({ directory, choose }) {
  const [value, setValue] = useState('')
  const [filters, setFilters] = useState({ page: 1, search: '' })
  const result = useDesignationResource(directory ? JSON.stringify(filters) : null, employees, 'employees')
  return <>
    <Text className="text-lg font-semibold">Select an employee</Text>
    <TextInput accessibilityLabel={directory ? 'Search employees' : 'Employee ID'} value={value} onChangeText={setValue}
      placeholder={directory ? 'Search by name' : 'Employee ID'} autoCapitalize="none"
      className="rounded-xl border border-slate-300 bg-white p-3 text-base" />
    <Choice selected label={directory ? 'Search' : 'Use employee ID'} onPress={() => directory ?
      setFilters({ page: 1, search: value.trim() }) : choose({ id: value.trim(), name: value.trim() })} />
    {directory && <>
      <LoadFeedback state={result} label="Loading employees" />
      {result.data?.rows.length === 0 && <Text>No employees found.</Text>}
      {result.data?.rows.map(row => <Choice key={row.id} label={row.name + ' · ' + categories[row.role] + ' · ' + row.id.slice(-8)}
        onPress={() => choose({ id: row.id, name: row.name })} />)}
      {(result.data?.next || filters.page > 1) && <View className="flex-row justify-between">
        <Choice label="Previous" disabled={filters.page === 1} onPress={() => setFilters({ ...filters, page: filters.page - 1 })} />
        <Choice label="Next" disabled={!result.data?.next} onPress={() => setFilters({ ...filters, page: result.data.next })} />
      </View>}
    </>}
  </>
}

function Breakdown({ data, receipt }) {
  return <View className="gap-3 rounded-xl border border-slate-200 bg-white p-4">
    <Text className="text-lg font-semibold text-teal-800">{receipt ? 'Settlement confirmed' : 'Salary preview'} · {data.month.slice(0, 7)}</Text>
    {[
      ['base_salary', 'Base salary'], ['opening_balance', 'Opening bonus balance'], ['net_bonus', 'Net bonus entries'],
      ['bonus_paid', 'Eligible bonus'], ['closing_balance', 'Bonus carried forward'], ['total_paid', 'Total salary'],
    ].map(([key, label]) => <View key={key} className="flex-row flex-wrap justify-between gap-2">
      <Text className="text-slate-700">{label}</Text>
      <Text className="font-semibold text-slate-900">{data[key]}</Text>
    </View>)}
    <Text className="text-slate-600">{data.entries.length ? 'Bonus entries · ' + data.entries.length : 'No bonus entries this month.'}</Text>
    <Text className="text-slate-600">Negative bonus balances carry forward without reducing base salary.</Text>
    {receipt && <Text selectable>Receipt · {data.id}{'\n'}Paid · {data.paid_at}</Text>}
  </View>
}

function MonthlySalary({ employee, session, reset }) {
  const [month, setMonth] = useState('')
  const [result, setResult] = useState({})
  const [confirm, setConfirm] = useState(false)
  const [saving, setSaving] = useState(false)
  const lock = useRef(false)
  const controller = useRef(null)
  useEffect(() => () => controller.current?.abort(), [])
  usePreventRemove(saving, ({ repeat }) => { if (!snapshot().session) repeat() })
  async function preview(notice = '') {
    if (lock.current || session !== snapshot().session) return
    controller.current?.abort()
    controller.current = new AbortController()
    const { signal } = controller.current
    setConfirm(false)
    setResult({ loading: true, notice })
    try {
      const data = await previewSalary(employee.id, month, signal)
      if (!signal.aborted) setResult({ data, notice })
    } catch (error) {
      if (!signal.aborted) setResult({ error: salaryMessage(error), notice })
    }
  }
  async function settle() {
    if (lock.current || !confirm || !result.data || result.receipt || session !== snapshot().session) return
    lock.current = true
    setSaving(true)
    setConfirm(false)
    try {
      const data = await settleSalary(employee.id, month, result.data)
      if (session === snapshot().session) setResult({ data, receipt: true })
    } catch (error) {
      if (session !== snapshot().session) return
      if (error.status === 409) {
        lock.current = false
        await preview('Settlement was not confirmed. Review the updated status.')
      } else setResult({ error: [400, 403, 404].includes(error.status) ? salaryMessage(error) :
        'Settlement outcome unknown. Check payment records and request a fresh preview before any further action.' })
    } finally {
      lock.current = false
      setSaving(false)
    }
  }
  const busy = saving || result.loading
  return <>
    <Text className="text-lg font-semibold">{employee.name}</Text>
    <Text selectable className="text-slate-600">Employee ID · {employee.id}</Text>
    <Choice label="Change employee" disabled={!!busy} onPress={reset} />
    <Text>Enter the next eligible closed month (YYYY-MM).</Text>
    <TextInput accessibilityLabel="Salary month" editable={!busy} value={month} maxLength={7} placeholder="YYYY-MM"
      className="rounded-xl border border-slate-300 bg-white p-3 text-base"
      onChangeText={value => { setMonth(value); setResult({}); setConfirm(false) }} />
    {!result.receipt && <Choice label="Load salary preview" selected disabled={!!busy} onPress={() => preview()} />}
    {busy && <ActivityIndicator accessibilityLabel={saving ? 'Settling salary' : 'Loading preview'} color="#0f766e" />}
    {!!result.notice && <Text accessibilityRole="alert" className="text-amber-900">{result.notice}</Text>}
    {!!result.error && <Text accessibilityRole="alert" className="text-red-800">{result.error}</Text>}
    {result.data && <Breakdown data={result.data} receipt={result.receipt} />}
    {result.data && !result.receipt && canSettle(session) && !busy && (confirm ? <>
      <Text>Confirm settlement of {result.data.total_paid} for {employee.name} for {month}?</Text>
      <Choice selected label="Confirm settlement" onPress={settle} />
      <Choice label="Cancel" onPress={() => setConfirm(false)} />
    </> : <Choice selected label="Settle salary" onPress={() => setConfirm(true)} />)}
  </>
}

export default function Compensation() {
  const { session } = useSyncExternalStore(subscribe, snapshot)
  const [selected, setSelected] = useState(null)
  const employee = selected?.session === session ? selected?.employee : null
  return <ScrollView className="bg-slate-50" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
    <View className="gap-3 p-5 pb-12">
      {!employee && canOpenDirectory(session, '/organization-policies/automatic-bonuses') &&
        <Choice label="Sales and recovery bonus rules" onPress={() => router.push('/organization-policies/automatic-bonuses')} />}
      {employee ? <MonthlySalary employee={employee} session={session} reset={() => setSelected(null)} /> :
        <EmployeePicker directory={session?.user.permissions.includes('employee:view')}
          choose={person => setSelected({ session, employee: person })} />}
    </View>
  </ScrollView>
}
