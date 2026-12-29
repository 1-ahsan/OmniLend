import { Text, View } from 'react-native'
import { displayTime as when } from '../../../components/dateOnly'
import { Button, label } from './StockCards'

export { when }

export function Pages({ data, change }) {
  if (!data || data.totalPages < 2) return null
  return <View className="flex-row flex-wrap items-center justify-between gap-2">
    <Button title="Previous" disabled={data.page <= 1} onPress={() => change(data.page - 1)} />
    <Text>Page {data.page} of {data.totalPages}</Text>
    <Button title="Next" disabled={data.page >= data.totalPages} onPress={() => change(data.page + 1)} />
  </View>
}

export function Panel({ title, children }) {
  return <View className="gap-2 rounded-2xl border border-slate-200 bg-white p-4">
    <Text accessibilityRole="header" className="text-lg font-semibold text-slate-900">{title}</Text>
    {children}
  </View>
}

export function Summary({ row, branches, children }) {
  const name = id => branches?.get(id) || id
  return <Panel title={row.transferNumber}>
    <Text className="font-semibold text-teal-700">{label(row.status)}</Text>
    <Text selectable>From · {name(row.sourceBranchId)}</Text>
    <Text selectable>To · {name(row.destinationBranchId)}</Text>
    <Text className="text-slate-600">Requested · {when(row.requestedAt)}</Text>
    {children}
  </Panel>
}

export function Contents({ transfer, names }) {
  const product = id => names?.get(id) || id
  return <>
    <Panel title="Products">
      {!transfer.items.length && <Text>No products listed.</Text>}
      {transfer.items.map(item => <Text selectable key={item.id}>{product(item.productId)} · Quantity {item.quantity}</Text>)}
    </Panel>
    <Panel title="Serialized units">
      {!transfer.units.length && <Text>No units listed.</Text>}
      {transfer.units.map(unit => <View key={unit.inventoryUnitId} className="gap-1 border-t border-slate-100 py-2">
        <Text selectable className="font-semibold">{product(unit.productId)} · {label(unit.status)}</Text>
        <Text selectable>Serial · {unit.serialNumber || '—'}</Text>
        <Text selectable>IMEI · {unit.imeis?.join(', ') || '—'}</Text>
        <Text selectable className="text-slate-600">Unit · {unit.inventoryUnitId}</Text>
      </View>)}
    </Panel>
  </>
}

export function TimelineEvent({ row }) {
  return <Panel title={[label(row.previousStatus), label(row.newStatus)].filter(Boolean).join(' → ')}>
    <Text>{when(row.createdAt)} · Version {row.version}</Text>
    {!!row.actorId && <Text selectable>Actor · {row.actorId}</Text>}
    {Object.entries(row.metadata || {}).filter(([, value]) => value != null && typeof value !== 'object')
      .map(([key, value]) => <Text selectable key={key}>{label(key.replace(/([A-Z])/g, ' $1'))} · {String(value)}</Text>)}
  </Panel>
}

export function Receipt({ row }) {
  const r = row.receipt
  return <Panel title={label(r.outcome)}>
    <Text>{when(row.createdAt)} · Version {row.version}</Text>
    <Text selectable>Inspected by · {row.attemptedBy}</Text>
    <Text>Expected {r.expectedQuantity} · Matched {r.matchedQuantity}</Text>
    <Text>Missing {r.missingQuantity} · Unexpected {r.unexpectedQuantity}</Text>
    {['missing', 'unexpected', 'mismatched', 'damaged'].map(key =>
      <View key={key} className="gap-1 border-t border-slate-100 pt-2">
        <Text className={r[key].length ? 'font-semibold text-amber-800' : 'text-slate-600'}>{label(key)}</Text>
        <Text selectable>{r[key].join('\n') || 'None'}</Text>
      </View>)}
    <Text className="font-semibold text-slate-900">Observed units</Text>
    {!r.observed.length && <Text>None</Text>}
    {r.observed.map((unit, index) => <View key={index} className="gap-1">
      <Text selectable>Serial · {unit.serialNumber || '—'}{unit.damaged ? ' · Damaged' : ''}</Text>
      <Text selectable>IMEI · {unit.imeis?.join(', ') || '—'}</Text>
    </View>)}
    {!!r.notes && <Text selectable>Notes · {r.notes}</Text>}
  </Panel>
}
