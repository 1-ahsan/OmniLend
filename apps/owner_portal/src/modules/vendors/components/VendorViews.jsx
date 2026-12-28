import { displayDay } from '../../../components/dateOnly'
import RecordLink from '../../procurement/RecordLink'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import LoadFeedback from '../../../components/LoadFeedback'
import SearchDropdown, { DropdownOptions } from '../../../components/SearchDropdown'
import { label } from '../../inventory/components/StockCards'
import { Panel, when } from '../../inventory/components/TransferCards'
import { amount } from '../services/vendorService'

export function VendorScreen({ state, filters, refresh, children }) {
  return <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={!!state.refreshing} onRefresh={refresh || state.refresh} />}>
      {filters}
      <LoadFeedback state={state} label="Loading vendor information" />
      {state.data?.rows?.length === 0 && <Text className="py-6 text-center text-slate-600">No matching records.</Text>}
      {children}
    </ScrollView>
  </SafeAreaView>
}

export function Choice({ title, options, value, change }) {
  return <SearchDropdown label={title} placeholder="All" searchLabel={'Search ' + title.toLowerCase()}
    value={label(value)} onSelect={row => change(row.id)}>
    {(q, choose) => <DropdownOptions choose={choose} selectedId={value || ''} subtitle={() => null}
      rows={options.map(id => ({ id, name: label(id) || 'All' }))
        .filter(row => row.name.toLowerCase().includes(q.toLowerCase()))} empty="No matches." />}
  </SearchDropdown>
}

export function VendorCard({ vendor, details, children }) {
  return <Panel title={vendor.name}>
    <Text className={vendor.isActive ? 'font-semibold text-teal-700' : 'text-slate-600'}>
      {vendor.vendorCode} · {vendor.isActive ? 'Active' : 'Inactive'}
    </Text>
    {[vendor.contactPerson, vendor.phone, vendor.city].some(Boolean) &&
      <Text selectable>{[vendor.contactPerson, vendor.phone, vendor.city].filter(Boolean).join(' · ')}</Text>}
    {details && <>
      {Object.entries({ Address: vendor.address, 'Alternate phone': vendor.alternatePhone, Email: vendor.email,
        'CNIC / NTN': vendor.cnicNtn, Notes: vendor.notes, 'Created by': vendor.createdBy })
        .map(([key, value]) => value ? <Text selectable key={key}>{key} · {value}</Text> : null)}
      <Text>Created · {when(vendor.createdAt)}</Text>
      <Text>Updated · {when(vendor.updatedAt)}</Text>
    </>}
    {children}
  </Panel>
}

function Amounts({ row, fields }) {
  return fields.map(key => <View key={key} className="flex-row flex-wrap justify-between gap-2">
    <Text className="text-slate-600">{label(key.replace(/([A-Z])/g, ' $1'))}</Text>
    <Text selectable className="shrink font-semibold text-slate-900">{amount(row[key])}</Text>
  </View>)
}

export function Balance({ data, branch, branchId }) {
  const rows = data.branches?.filter(row => !branchId || row.branchId === branchId)
  return <>
    <Panel title={branchId ? branch(branchId) : 'All branches'}>
      <Amounts row={data} fields={['totalPurchases', 'totalReturns', 'grossPurchases', 'effectiveObligation',
        'totalPayments', 'grossOutstanding', 'availableAdvance']} />
      <View className="border-t border-slate-200 pt-3">
        <Amounts row={data} fields={['netPayable']} />
      </View>
    </Panel>
    <Text className="text-lg font-semibold text-slate-900">Branch breakdown</Text>
    {!rows?.length && <Text>No branch breakdown available.</Text>}
    {rows?.map(row => <Panel key={row.branchId} title={branch(row.branchId)}>
      <Amounts row={row} fields={['outstanding', 'advance', 'netPayable']} />
    </Panel>)}
  </>
}

export function FinancialRecord({ row, section, branch }) {
  const ledger = section === 'ledger'
  const advance = section === 'advances'
  return <Panel title={ledger ? label(row.entryType) : row.referenceNumber}>
    <Text selectable>{branch(row.branchId)}</Text>
    <Text>{displayDay(ledger ? row.transactionDate : advance ? row.paymentDate : row.purchaseDate)}</Text>
    {ledger ? <>
      {!!row.description && <Text>{row.description}</Text>}
      <Amounts row={row} fields={['debit', 'credit', 'runningBalance']} />
      <RecordLink kind="purchases" id={row.purchaseId} />
      <RecordLink kind="vendor-payments" id={row.paymentId} />
      <RecordLink kind="purchase-returns" id={row.purchaseReturnId} />
      {Object.entries({ 'Reversal of': row.reversalOf })
        .map(([key, value]) => value ? <Text key={key} selectable>{key} · {value}</Text> : null)}
      <Text className="text-slate-600">Posted · {when(row.postedAt)}</Text>
    </> : <>
      <Amounts row={row} fields={[advance ? 'availableAdvance' : 'outstanding']} />
      <RecordLink kind={advance ? 'vendor-payments' : 'purchases'} id={row.id}
        title={advance ? 'Payment details' : 'Purchase details'} />
    </>}
  </Panel>
}
