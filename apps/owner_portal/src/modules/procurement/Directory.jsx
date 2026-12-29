import { displayDay } from '../../components/dateOnly'
import { useCallback, useState } from 'react'
import { Text, TextInput, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import DatePicker from '../../components/DatePicker'
import SearchDropdown, { DropdownOptions } from '../../components/SearchDropdown'
import LoadFeedback from '../../components/LoadFeedback'
import { snapshot } from '../auth/session'
import BranchDropdown from '../employees/components/BranchDropdown'
import { canViewInventory, inventoryPage } from '../inventory/services/inventoryService'
import { branchNames } from '../inventory/services/transferService'
import { useInventory } from '../inventory/useInventory'
import { Button, label } from '../inventory/components/StockCards'
import { Panel, Pages, when } from '../inventory/components/TransferCards'
import { amount, vendorPage, canViewVendor } from '../vendors/services/vendorService'
import { Choice, VendorScreen } from '../vendors/components/VendorViews'
import { permitted, directory, statuses, vendorNames } from './service'
import RecordLink from './RecordLink'

function Options({ product, purchase, q, choose, selected }) {
  const [page, setPage] = useState(1)
  const state = useInventory(useCallback(signal => purchase
    ? directory('purchases', { q, page }, signal)
    : product
    ? inventoryPage('overview', { q }, page, signal)
    : vendorPage({ q, page }, signal), [product, purchase, page, q]))
  const rows = state.data?.rows.map(row => ({
    id: product ? row.productId : row.id, name: purchase ? row.referenceNumber : row.name,
    detail: purchase ? displayDay(row.purchaseDate) : product ? [row.company, row.model].filter(Boolean).join(' · ') : row.vendorCode,
  })) || []
  return <>
    <LoadFeedback state={state} label="Loading options" />
    {state.data && <DropdownOptions rows={[{ id: '', name: purchase ? 'All purchases' : product ? 'All products' : 'All vendors' }, ...rows]}
      selectedId={selected} choose={choose} subtitle={row => row.detail}
      footer={<Pages data={state.data} change={setPage} />} />}
  </>
}

function Lookup({ purchase = false, product = false, value, selected, change }) {
  const title = purchase ? 'Purchase' : product ? 'Product' : 'Vendor'
  return <SearchDropdown label={title} searchLabel={'Search ' + title.toLowerCase() + 's'}
    placeholder={'All ' + title.toLowerCase() + 's'} value={value} onSelect={change}>
    {(q, choose) => <Options key={q} purchase={purchase} product={product} q={q} choose={choose} selected={selected} />}
  </SearchDropdown>
}

export default function Directory({ kind }) {
  const purchase = kind === 'purchases'
  const returns = kind === 'purchase-returns'
  const { vendorId, purchaseId, purchaseName, status } = useLocalSearchParams()
  const [draft, setDraft] = useState({ vendorId, purchaseId, purchaseName,
    status: statuses[kind].includes(status) ? status : '' })
  const [filters, setFilters] = useState(draft)
  const [page, setPage] = useState(1)
  const state = useInventory(useCallback(signal => directory(kind, { ...filters, page }, signal), [kind, filters, page]))
  const branches = useInventory(branchNames)
  const rows = state.data?.rows
  const names = useInventory(useCallback(signal =>
    vendorNames([filters.vendorId, ...(rows || []).map(row => row.vendorId)], signal), [rows, filters.vendorId]))
  const choices = Array.from(branches.data || [], ([id, name]) => ({ id, name }))
  const change = field => value => setDraft(old => ({ ...old, [field]: value }))
  const select = field => row => setDraft(old => ({ ...old, [field + 'Id']: row.id, [field + 'Name']: row.name }))
  const apply = () => { setFilters(draft); setPage(1) }
  function clear() {
    const empty = {}
    setFilters(empty)
    setDraft(empty)
    setPage(1)
  }
  const session = snapshot().session
  return <VendorScreen state={state} refresh={() => { state.refresh(); branches.refresh() }} filters={<>
    {purchase && <TextInput className="rounded-xl border border-slate-300 bg-white p-3 text-base text-slate-900"
      accessibilityLabel="Purchase reference" placeholder="Purchase reference" maxLength={100}
      value={draft.q || ''} onChangeText={change('q')} onSubmitEditing={apply} returnKeyType="search" />}
    <LoadFeedback state={branches} label="Loading branches" />
    <BranchDropdown label="Branch" choices={[{ id: '', name: 'All branches' }, ...choices]}
      selected={draft.branchId || ''} onSelect={change('branchId')} />
    {canViewVendor(session) ? <Lookup selected={draft.vendorId} change={select('vendor')}
      value={draft.vendorName || names.data?.get(draft.vendorId) || draft.vendorId} />
      : !!draft.vendorId && <Text>Vendor · {draft.vendorId}</Text>}
    {purchase && canViewInventory(session) &&
      <Lookup product selected={draft.productId} value={draft.productName} change={select('product')} />}
    {returns && permitted(session, 'purchases') &&
      <Lookup purchase selected={draft.purchaseId} value={draft.purchaseName || draft.purchaseId} change={select('purchase')} />}
    {returns && <>
      <DatePicker label="Created from" value={draft.from} maximum={draft.to} onChange={change('from')} />
      <DatePicker label="Created through" value={draft.to} minimum={draft.from} onChange={change('to')} />
    </>}
    <Choice title="Status" options={['', ...statuses[kind]]} value={draft.status} change={change('status')} />
    {purchase && <>
      <DatePicker label="From" value={draft.fromDate} maximum={draft.toDate} onChange={change('fromDate')} />
      <DatePicker label="Through" value={draft.toDate} minimum={draft.fromDate} onChange={change('toDate')} />
    </>}
    <View className="flex-row gap-2">
      <Button primary title="Apply filters" onPress={apply} />
      <Button title="Clear" onPress={clear} />
    </View>
    {draft !== filters && <Text className="text-amber-800">Apply filters to update results.</Text>}
  </>}>
    {state.data && <Text className="font-semibold text-slate-600">{state.data.total} {returns ? 'returns' : purchase ? 'purchases' : 'payments'}</Text>}
    {rows?.map(row => <Panel key={row.id} title={row.referenceNumber}>
      <Text className="font-semibold text-teal-700">{label(row.status)} · {returns ? when(row.createdAt) : displayDay(purchase ? row.purchaseDate : row.paymentDate)}</Text>
      <Text>{names.data?.get(row.vendorId) || row.vendorId}</Text>
      <Text>{branches.data?.get(row.branchId) || row.branchId}</Text>
      <Text>Amount · {amount(purchase || returns ? row.totalAmount : row.amount)}</Text>
      {(purchase || returns) && <Text>Quantity · {row.totalQuantity ?? '—'}</Text>}
      <RecordLink kind={kind} id={row.id} title={returns ? 'Return details' : purchase ? 'Purchase details' : 'Payment details'} />
    </Panel>)}
    <Pages data={state.data} change={setPage} />
  </VendorScreen>
}
