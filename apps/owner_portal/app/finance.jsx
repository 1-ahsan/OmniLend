import { useState, useSyncExternalStore } from 'react'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { snapshot, subscribe } from '../src/modules/auth/session'
import { canOpenDirectory } from '../src/modules/auth/ownerRoutes'
import { useOwnerRead } from '../src/modules/useOwnerRead'
import { balances, branchNames, canRead, custodians, financePage, financeDetail, financeReceipt, money } from '../src/modules/finance/finance'
import { Choice } from '../src/modules/organizationPolicies/components/PolicyChoices'
import BranchDropdown from '../src/modules/employees/components/BranchDropdown'
import LoadFeedback from '../src/components/LoadFeedback'
import { displayTime, displayDay } from '../src/components/dateOnly'

const titles = { sales: 'Sales', payments: 'Confirmed collections', 'cash-handovers': 'Cash handovers' }
const title = value => typeof value === 'string' ? value.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase()) : 'Unavailable'
const open = params => router.push({ pathname: '/finance', params })

function Amount({ label, value }) {
  return <View className="flex-row flex-wrap justify-between gap-2">
    <Text className="text-slate-600">{label}</Text>
    <Text className="font-semibold text-slate-900">{money(value)}</Text>
  </View>
}

function Balance({ session, branchId, role, employeeId, refresh }) {
  const query = { branchId, role, employeeId, refresh }
  const cash = useOwnerRead(session, balances, canRead(session, 'cash-handovers') ? { ...query, kind: 'cash-handovers' } : null)
  const payment = useOwnerRead(session, balances, canRead(session, 'payments') && role === 'operator' ?
    { ...query, kind: 'payments' } : null)
  return <View className="gap-2 rounded-xl bg-white p-4">
    <Text className="font-semibold">{title(role)} balance</Text>
    <LoadFeedback state={cash} label="Loading cash balances" />
    {cash.data && <>
      <Amount label="Custody" value={cash.data.custody} />
      {Object.hasOwn(cash.data, 'reserved') && <Amount label="Reserved" value={cash.data.reserved} />}
      {Object.hasOwn(cash.data, 'available') && <Amount label="Available" value={cash.data.available} />}
    </>}
    <LoadFeedback state={payment} label="Loading payment balance" />
    {payment.data && <Amount label="Before reservations" value={payment.data.amount} />}
  </View>
}

function Custody({ session, branches, refresh }) {
  const [branchId, setBranch] = useState('')
  const [role, setRole] = useState('operator')
  const [page, setPage] = useState(1)
  const [selection, select] = useState(null)
  const staff = useOwnerRead(session, custodians, branchId ? { branchId, role, page, refresh } : null)
  function change(update) {
    select(null)
    setPage(1)
    update()
  }
  return <>
    <Text className="text-lg font-semibold">Cash by custodian</Text>
    {branches?.length === 0 && <Text>No branches available.</Text>}
    {!!branches?.length && <BranchDropdown label="Branch" choices={branches} selected={branchId}
      onSelect={id => change(() => setBranch(id))} />}
    {canRead(session, 'cash-handovers') && <View className="flex-row gap-2">
      {['operator', 'manager'].map(value => <Choice key={value} label={title(value)} selected={value === role}
        onPress={() => change(() => setRole(value))} />)}
    </View>}
    <LoadFeedback state={staff} label="Loading custodians" />
    {staff.data?.rows.length === 0 && <Text>No matching custodians.</Text>}
    {staff.data?.rows.map(person => <Choice key={person.id} label={person.name} selected={selection === person.id}
      onPress={() => select(person.id)} />)}
    {(page > 1 || staff.data?.next) && <View className="flex-row justify-between">
      <Choice label="Previous" disabled={page === 1} onPress={() => { select(null); setPage(page - 1) }} />
      <Choice label="Next" disabled={!staff.data?.next} onPress={() => { select(null); setPage(staff.data.next) }} />
    </View>}
    {staff.data?.rows.some(person => person.id === selection) &&
      <Balance session={session} branchId={branchId} role={role} employeeId={selection} refresh={refresh} />}
  </>
}

function Receipt({ session, kind, row, refresh }) {
  const state = useOwnerRead(session, financeReceipt, { kind, row, refresh })
  return <View className="gap-2 rounded-xl bg-teal-50 p-4">
    <Text className="font-semibold text-teal-900">Confirmed {kind === 'payments' ? 'payment' : 'handover'} receipt</Text>
    <LoadFeedback state={state} label="Verifying receipt" />
    {state.data && <>
      <Text>Confirmed · {displayTime(state.data.confirmedAt)}</Text>
      <Amount label="Amount" value={state.data.amount} />
      {state.data.lines?.map((line, i) => <View key={i} className="gap-1 border-t border-teal-200 pt-2">
        <Amount label={line.kind === 'down_payment' ? 'Down payment' : 'Installment ' + line.installmentNo} value={line.amount} />
        {line.kind === 'installment' && <>
          <Text>Due · {displayDay(line.dueDate)}</Text>
          <Amount label="Scheduled amount" value={line.installmentAmount} />
        </>}
      </View>)}
    </>}
  </View>
}

function Record({ session, row, kind, details, branches, refresh }) {
  const branch = branches?.find(item => item.id === row.branchId)
  return <View className="gap-2 rounded-xl border border-slate-200 bg-white p-4">
    {!!branch && <Text className="font-semibold text-slate-600">{branch.name}</Text>}
    {kind === 'sales' ? <>
      <Text className="text-lg font-semibold">{title(row.mode)} · {title(row.lifecycle)}</Text>
      <Text>Approved · {displayTime(row.approvedAt)}</Text>
      <Amount label="Selling price" value={row.totalAmount} />
      {row.lifecycle !== 'cancelled' && <>
        <Amount label="Outstanding" value={row.outstanding} />
        {row.overdue && <Amount label="Overdue" value={row.overdueAmount} />}
      </>}
      {details && <>
        <Text>Payment status · {title(row.financialStatus)}</Text>
        {!!row.deliveredAt && <Text>Delivered · {displayTime(row.deliveredAt)}</Text>}
        <Amount label="Down payment due" value={row.downPaymentDue} />
        {canRead(session, 'payments') && <Choice label="Confirmed collections for this sale"
          onPress={() => open({ kind: 'payments', saleId: row.id })} />}
        <Text className="text-lg font-semibold">Installment schedule</Text>
        {!row.installments.length && <Text>No scheduled installments.</Text>}
        {row.installments.map(line => <View key={line.id} className="gap-1 border-t border-slate-200 pt-3">
          <Text className={line.overdue ? 'font-bold text-amber-800' : 'font-semibold text-slate-900'}>
            Installment {line.installmentNo} · {line.overdue ? 'Overdue' : title(line.status)}
          </Text>
          <Text>Due · {displayDay(line.dueDate)}</Text>
          <Amount label="Scheduled" value={line.amount} /><Amount label="Paid" value={line.paid} />
          <Amount label="Outstanding" value={line.outstanding} />
          {line.isPartial && <Text>Partially paid</Text>}
        </View>)}
      </>}
    </> : <>
      {kind === 'payments' ? <>
        <Text className="text-lg font-semibold">{title(row.paymentMethod)} · {title(row.status)}</Text>
        <Text>Confirmed · {displayTime(row.confirmedAt)}</Text>
        {details && canRead(session, 'sales') && <Choice label="View sale" onPress={() => open({ kind: 'sales', recordId: row.saleId })} />}
      </> : <>
        <Text className="text-lg font-semibold">{row.managerInitiated ? 'Manager request' : 'Operator handover'} · {title(row.status)}</Text>
        <Text>Initiated · {displayTime(row.initiatedAt)}</Text>
        {!!row.handedOverAt && <Text>Handed over · {displayTime(row.handedOverAt)}</Text>}
        {!!row.decidedAt && <Text>Decided · {displayTime(row.decidedAt)}</Text>}
        {row.countedAmount != null && <Amount label="Counted" value={row.countedAmount} />}
      </>}
      <Amount label="Amount" value={row.amount} />
      {details && row.status === 'confirmed' && <Receipt session={session} kind={kind} row={row} refresh={refresh} />}
      {details && kind === 'cash-handovers' && ['operator', 'manager'].map(role =>
        <Balance key={role} session={session} branchId={row.branchId} employeeId={row[role + 'Id']} role={role} refresh={refresh} />)}
    </>}
    {!details && <Choice label="View details" onPress={() => open({ kind, recordId: row.id })} />}
  </View>
}

export default function Finance() {
  const { session } = useSyncExternalStore(subscribe, snapshot)
  const { kind: initial, saleId, recordId } = useLocalSearchParams()
  const sections = Object.keys(titles).filter(key => canRead(session, key))
  const branchView = canOpenDirectory(session, '/branches')
  const custody = branchView && canOpenDirectory(session, '/employees') &&
    (canRead(session, 'payments') || canRead(session, 'cash-handovers'))
  const [filters, setFilters] = useState({ kind: initial || sections[0], page: 1 })
  const [refresh, reload] = useState(0)
  const { kind, page } = filters
  const allowed = canRead(session, kind)
  const scoped = !!recordId || !!saleId
  const branches = useOwnerRead(session, branchNames, branchView ? { refresh } : null)
  const state = useOwnerRead(session, recordId ? financeDetail : financePage,
    allowed ? { ...filters, saleId, recordId, refresh } : null)
  if (!allowed && !(kind === 'balances' && custody)) return <Text className="p-5">Access restricted.</Text>
  return <ScrollView className="bg-slate-50" refreshControl={<RefreshControl refreshing={false} onRefresh={() => reload(value => value + 1)} />}>
    <View className="gap-3 p-5 pb-12">
      {scoped ? <Text className="text-xl font-semibold">{titles[kind]}{saleId ? ' for this sale' : ''}</Text> :
        <View className="flex-row flex-wrap gap-2">
          {[...sections, ...(custody ? ['balances'] : [])].map(key => <Choice key={key}
            label={titles[key] ?? 'Custody balances'} selected={kind === key} onPress={() => setFilters({ kind: key, page: 1 })} />)}
        </View>}
      <LoadFeedback state={branches} label="Loading branches" />
      {kind === 'balances' ? <Custody session={session} branches={branches.data} refresh={refresh} /> : <>
        {kind === 'sales' && !recordId && <>
          {!!branches.data?.length && <BranchDropdown label="Branch" selected={filters.branchId ?? ''}
            choices={[{ id: '', name: 'All branches' }, ...branches.data]}
            onSelect={branchId => setFilters({ ...filters, branchId, page: 1 })} />}
          <View className="flex-row flex-wrap gap-2">
            {[['', 'All'], ['active_repayment', 'Active repayment'], ['overdue', 'Overdue'],
              ['awaiting_payment', 'Awaiting payment'], ['awaiting_delivery', 'Awaiting delivery'],
              ['settled', 'Settled'], ['cancelled', 'Cancelled']].map(([value, label]) =>
              <Choice key={value} label={label} selected={(filters.overdue ? 'overdue' : filters.lifecycle ?? '') === value}
                onPress={() => setFilters({ ...filters, page: 1, overdue: value === 'overdue', lifecycle: value === 'overdue' ? '' : value })} />)}
          </View>
        </>}
        <LoadFeedback state={state} label="Loading financial records" />
        {state.data && (recordId ? <Record session={session} row={state.data} kind={kind} details branches={branches.data} refresh={refresh} /> :
          <>
            {!state.data.rows.length && <Text>No matching records.</Text>}
            {state.data.rows.map(row => <Record key={row.id} session={session} row={row} kind={kind} branches={branches.data} />)}
            <View className="flex-row items-center justify-between">
              <Choice label="Previous" disabled={page === 1} onPress={() => setFilters({ ...filters, page: page - 1 })} />
              <Text>Page {page}</Text>
              <Choice label="Next" disabled={!state.data.more} onPress={() => setFilters({ ...filters, page: page + 1 })} />
            </View>
          </>)}
      </>}
    </View>
  </ScrollView>
}
