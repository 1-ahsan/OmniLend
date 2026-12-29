import { useCallback, useState } from 'react'
import { Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { snapshot } from '../../src/modules/auth/session'
import { useInventory } from '../../src/modules/inventory/useInventory'
import { canViewInventory } from '../../src/modules/inventory/services/inventoryService'
import { branchNames, productNames } from '../../src/modules/inventory/services/transferService'
import { Button, label } from '../../src/modules/inventory/components/StockCards'
import { Panel, Pages, when } from '../../src/modules/inventory/components/TransferCards'
import { VendorScreen } from '../../src/modules/vendors/components/VendorViews'
import { amount } from '../../src/modules/vendors/services/vendorService'
import { details, historyPage, permitted, reconciliation, vendorNames } from '../../src/modules/procurement/service'
import RecordLink from '../../src/modules/procurement/RecordLink'
import Values from '../../src/modules/procurement/Values'
import LoadFeedback from '../../src/components/LoadFeedback'

const kind = 'purchase-returns'

function Units({ row }) {
  const names = useInventory(useCallback(signal => productNames({ items: [], units: row.units }, signal), [row]))
  return <>
    <Panel title="Lifecycle">
      <Text>Version · {row.version ?? '—'}</Text>
      <Text selectable>Created · {when(row.createdAt)} · {row.createdBy || '—'}</Text>
      {!!row.submittedAt && <Text>Submitted · {when(row.submittedAt)}</Text>}
      {row.status === 'approved' && <>
        <Text selectable>Approved · {when(row.approvedAt)} · {row.approvedBy || '—'}</Text>
        <Text>Approval mode · {label(row.approvalMode) || '—'}</Text>
      </>}
      {row.status === 'rejected' && <>
        <Text selectable>Rejected · {when(row.rejectedAt)} · {row.rejectedBy || '—'}</Text>
        <Text>Rejection reason · {row.rejectionReason || '—'}</Text>
      </>}
    </Panel>
    <Text className="text-lg font-semibold text-slate-900">Return units</Text>
    {!row.units.length && <Text>No units recorded.</Text>}
    {row.units.map(unit => <Panel key={unit.inventoryUnitId} title={names.data?.get(unit.productId) || unit.productId}>
      <Text>Unit cost · {amount(unit.unitCost)}</Text>
      <Text selectable>Serial · {unit.serialNumber || '—'}</Text>
      <Text selectable>IMEI · {unit.imeis?.join(', ') || '—'}</Text>
      <Text selectable>Purchase item · {unit.purchaseItemId || '—'}</Text>
      {canViewInventory(snapshot().session)
        ? <Button title="Inventory unit" onPress={() => router.push({
          pathname: '/inventory/units/[id]', params: { id: unit.inventoryUnitId },
        })} />
        : <Text selectable>Unit · {unit.inventoryUnitId}</Text>}
    </Panel>)}
  </>
}

function History({ row }) {
  const [page, setPage] = useState(1)
  const state = useInventory(useCallback(signal =>
    historyPage(kind, row.id, 'history', page, signal), [row, page]))
  return <>
    <LoadFeedback state={state} label="Loading return history" />
    {state.data && <Text>{state.data.total} events</Text>}
    {state.data?.rows.length === 0 && <Text>No events recorded.</Text>}
    {state.data?.rows.map(entry => <Panel key={entry.id} title={label(entry.event)}>
      <Text>{when(entry.createdAt)} · Version {entry.version ?? '—'}</Text>
      <Text selectable>Actor · {entry.createdBy || '—'}</Text>
      <Text className="font-semibold text-slate-600">Before</Text>
      <Values data={entry.previousValues} />
      <Text className="font-semibold text-teal-700">After</Text>
      <Values data={entry.newValues} />
    </Panel>)}
    <Pages data={state.data} change={setPage} />
  </>
}

function Reconciliation({ row }) {
  const state = useInventory(useCallback(signal => reconciliation(row, signal), [row]))
  const data = state.data
  return <>
    <LoadFeedback state={state} label="Loading reconciliation" />
    {data && <>
      <Panel title="Financial reconciliation">
        <Text>Obligation · {amount(data.previousObligation)} → {amount(data.newObligation)}</Text>
        <Text>Allocated · {amount(data.previousAllocated)} → {amount(data.newAllocated)}</Text>
        <Text>Released advance · {amount(data.releasedAdvance)}</Text>
        <Text>Outstanding · {amount(data.outstanding)}</Text>
      </Panel>
      {!data.changes.length && <Text>No allocation adjustments.</Text>}
      {data.changes.map(change => <Panel key={change.allocationId} title={'Allocation adjustment · Version ' + change.version}>
        <RecordLink kind="vendor-payments" id={change.paymentId} />
        <Text selectable>Allocation · {change.allocationId}</Text>
        <Text>Amount · {amount(change.previousAmount)} → {amount(change.newAmount)}</Text>
        <Text>Released · {amount(change.released)}</Text>
        <Text selectable>Reversal · {change.reversalId || '—'}</Text>
        <Text selectable>Replacement · {change.replacementId || '—'}</Text>
      </Panel>)}
    </>}
  </>
}

export default function ReturnDetails() {
  const { id } = useLocalSearchParams()
  const [tab, setTab] = useState('Details')
  const state = useInventory(useCallback(signal => details(kind, id, signal), [id]))
  const row = state.data
  const branches = useInventory(branchNames)
  const names = useInventory(useCallback(signal => vendorNames([row?.vendorId], signal), [row]))
  const purchase = useInventory(useCallback(async signal => {
    if (!row || !permitted(snapshot().session, 'purchases')) return null
    return details('purchases', row.purchaseId, signal)
  }, [row]))
  const tabs = ['Details']
  if (permitted(snapshot().session, kind, true)) {
    tabs.push('History')
    if (row?.status === 'approved') tabs.push('Reconciliation')
  }
  const active = tabs.includes(tab) ? tab : 'Details'
  return <VendorScreen state={state} refresh={() => { state.refresh(); branches.refresh() }}>
    {row && <>
      <Panel title={row.referenceNumber}>
        <Text className="font-semibold text-teal-700">{label(row.status)}</Text>
        <Text selectable>Branch · {branches.data?.get(row.branchId) || row.branchId}</Text>
        <Text selectable>Vendor · {names.data?.get(row.vendorId) || row.vendorId}</Text>
        <RecordLink kind="purchases" id={row.purchaseId} title={'Purchase · ' +
          (purchase.data?.id === row.purchaseId ? purchase.data.referenceNumber || row.purchaseId : row.purchaseId)} />
        <Text>Reason · {row.reason || '—'}</Text>
        <Text>Quantity · {row.totalQuantity ?? '—'}</Text>
        <Text>Total · {amount(row.totalAmount)}</Text>
      </Panel>
      {tabs.length > 1 && <View className="flex-row flex-wrap gap-2">
        {tabs.map(title => <Button key={title} title={title} primary={active === title} onPress={() => setTab(title)} />)}
      </View>}
      {active === 'Details' ? <Units row={row} /> : active === 'History'
        ? <History row={row} /> : <Reconciliation row={row} />}
    </>}
  </VendorScreen>
}
