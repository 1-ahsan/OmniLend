import { useCallback, useState } from 'react'
import { Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { snapshot } from '../auth/session'
import { useInventory } from '../inventory/useInventory'
import { branchNames, productNames } from '../inventory/services/transferService'
import { Button, label } from '../inventory/components/StockCards'
import { Panel, Pages, when } from '../inventory/components/TransferCards'
import { amount } from '../vendors/services/vendorService'
import { VendorScreen } from '../vendors/components/VendorViews'
import LoadFeedback from '../../components/LoadFeedback'
import { details, historyPage, permitted, vendorNames } from './service'
import RecordLink from './RecordLink'

function Purchase({ row }) {
  const products = useInventory(useCallback(signal => productNames({ items: row.items, units: [] }, signal), [row]))
  return <>
    <Panel title="Purchase summary">
      <Text>Quantity · {row.totalQuantity ?? '—'}</Text>
      <Text>Total · {amount(row.totalAmount)}</Text>
      <Text>Received · {when(row.receivedAt)}</Text>
      {row.status === 'received' && <>
        <Text>Return status · {label(row.returnState) || '—'}</Text>
        <Text>Received quantity · {row.receivedQuantity ?? '—'}</Text>
        <Text>Returned quantity · {row.returnedQuantity ?? '—'}</Text>
        <Text>Pending return · {row.pendingReturnQuantity ?? '—'}</Text>
        <Text>Returned amount · {amount(row.returnedAmount)}</Text>
        <Text>Effective obligation · {amount(row.effectiveObligation)}</Text>
      </>}
    </Panel>
    {!row.items.length && <Text>No items recorded.</Text>}
    {row.items.map(item => <Panel key={item.id} title={products.data?.get(item.productId) || item.productId}>
      <Text>Quantity · {item.quantity ?? '—'}</Text>
      <Text>Unit cost · {amount(item.unitCost)}</Text>
      <Text>Subtotal · {amount(item.subtotal)}</Text>
      {item.units.map((unit, index) => <View key={index} className="border-t border-slate-100 pt-2">
        <Text selectable>Serial · {unit.serialNumber || '—'}</Text>
        <Text selectable>IMEI · {unit.imeis?.join(', ') || '—'}</Text>
      </View>)}
    </Panel>)}
  </>
}

function Payment({ row }) {
  return <>
    <Panel title="Payment summary">
      <Text>Amount · {amount(row.amount)}</Text>
      <Text>Available advance · {amount(row.availableAdvance)}</Text>
      <Text>Method · {label(row.paymentMethod) || '—'}</Text>
      <Text selectable>Reference · {row.reference || '—'}</Text>
      <Text>Submitted · {when(row.submittedAt)}</Text>
    </Panel>
    <Panel title="Current allocations">
      {!row.allocations.length && <Text>No purchase allocations.</Text>}
      {row.allocations.map((entry, index) => <View key={index} className="border-t border-slate-100 pt-2">
        <RecordLink kind="purchases" id={entry.purchaseId} />
        <Text>Allocated · {amount(entry.amount)}</Text>
      </View>)}
    </Panel>
  </>
}

function Values({ data }) {
  if (data == null || typeof data !== 'object') return <Text selectable>{String(data ?? '—')}</Text>
  return Object.entries(data).map(([key, value]) => {
    const name = label(key.replace(/([A-Z])/g, ' $1'))
    if (value && typeof value === 'object') return <View key={key} className="pl-2">
      <Text className="font-medium">{name}</Text>
      <Values data={value} />
    </View>
    const text = /amount|cost|subtotal|obligation|advance/i.test(key) ? amount(value) : String(value ?? '—')
    return <Text selectable key={key}>{name} · {text}</Text>
  })
}

function Correction({ entry }) {
  return <Panel title={'Correction · ' + when(entry.createdAt)}>
    <Text selectable>Corrected by · {entry.correctedBy || '—'}</Text>
    <Text>Reason · {entry.reason || '—'}</Text>
    <Text className="font-semibold text-slate-600">Before {entry.previousVersion ?? ''}</Text>
    <Values data={entry.previousValues} />
    <Text className="font-semibold text-teal-700">After {entry.newVersion ?? ''}</Text>
    <Values data={entry.newValues} />
  </Panel>
}

function Allocation({ entry }) {
  return <Panel title={entry.reversalOf ? 'Allocation reversal' : 'Original allocation'}>
    <Text>{when(entry.createdAt)} · Payment version {entry.paymentVersion ?? '—'}</Text>
    <Text>Amount · {amount(entry.amount)}</Text>
    <RecordLink kind="purchases" id={entry.purchaseId} />
    <Text selectable>Allocation ID · {entry.id}</Text>
    {!!entry.reversalOf && <Text selectable>Reversal of · {entry.reversalOf}</Text>}
    {!!entry.purchaseReturnId && <Text selectable>Purchase return · {entry.purchaseReturnId}</Text>}
    <Text selectable>Created by · {entry.createdBy || '—'}</Text>
  </Panel>
}

function History({ kind, row, section }) {
  const [page, setPage] = useState(1)
  const state = useInventory(useCallback(signal => historyPage(kind, row.id, section, page, signal),
    [kind, row, section, page]))
  return <>
    <LoadFeedback state={state} label="Loading history" />
    {state.data && <Text>{state.data.total} history records</Text>}
    {state.data?.rows.length === 0 && <Text>No history recorded.</Text>}
    {state.data?.rows.map(entry => section === 'corrections'
      ? <Correction key={entry.id} entry={entry} /> : <Allocation key={entry.id} entry={entry} />)}
    <Pages data={state.data} change={setPage} />
  </>
}

export default function Details({ kind }) {
  const { id } = useLocalSearchParams()
  const [section, setSection] = useState('details')
  const state = useInventory(useCallback(signal => details(kind, id, signal), [kind, id]))
  const row = state.data
  const branches = useInventory(branchNames)
  const names = useInventory(useCallback(signal => vendorNames([row?.vendorId], signal), [row]))
  const purchase = kind === 'purchases'
  const history = permitted(snapshot().session, kind, true)
  return <VendorScreen state={state} refresh={() => { state.refresh(); branches.refresh() }}>
    {row && <>
      <Panel title={row.referenceNumber}>
        <Text className="font-semibold text-teal-700">{label(row.status)} · Version {row.version ?? '—'}</Text>
        <Text>{purchase ? row.purchaseDate : row.paymentDate}</Text>
        <Text selectable>Vendor · {names.data?.get(row.vendorId) || row.vendorId}</Text>
        <Text selectable>Branch · {branches.data?.get(row.branchId) || row.branchId}</Text>
        <Text selectable>Created by · {row.createdBy || '—'}</Text>
        {purchase && <Text>Created · {when(row.createdAt)}</Text>}
        {!!row.approvedBy && <Text selectable>Approved by · {row.approvedBy}</Text>}
        {!!row.approvedAt && <Text>Approved · {when(row.approvedAt)}</Text>}
        {!!row.rejectedBy && <Text selectable>Rejected by · {row.rejectedBy}</Text>}
        {!!row.rejectionReason && <Text>Rejection reason · {row.rejectionReason}</Text>}
        {!!row.notes && <Text>Notes · {row.notes}</Text>}
      </Panel>
      {history && <View className="flex-row flex-wrap gap-2">
        <Button title="Details" primary={section === 'details'} onPress={() => setSection('details')} />
        {!purchase && <Button title="Allocation history" primary={section === 'allocations'} onPress={() => setSection('allocations')} />}
        <Button title="Corrections" primary={section === 'corrections'} onPress={() => setSection('corrections')} />
      </View>}
      {history && section !== 'details' ? <History key={section} kind={kind} row={row} section={section} />
        : purchase ? <Purchase row={row} /> : <Payment row={row} />}
    </>}
  </VendorScreen>
}
