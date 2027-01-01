import { displayTime as date } from '../../../components/dateOnly'
import RecordLink from '../../procurement/RecordLink'
import { Pressable, Text, View } from 'react-native'
import { snapshot } from '../../auth/session'
import { canOpenDirectory } from '../../auth/ownerRoutes'
import { router } from 'expo-router'

export const label = value => value?.replaceAll('_', ' ').toLowerCase().replace(/^./, c => c.toUpperCase())

export function Button({ title, onPress, disabled = false, primary = false }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    className={'rounded-xl px-4 py-3 disabled:opacity-40 ' + (primary ? 'bg-teal-700' : 'bg-teal-50')}>
    <Text className={primary ? 'font-semibold text-white' : 'font-semibold text-teal-800'}>{title}</Text>
  </Pressable>
}

function Card({ row, children }) {
  return <View className="gap-2 rounded-2xl border border-slate-200 bg-white p-4">
    <Text className="text-lg font-semibold text-slate-900">{row.name}</Text>
    {!!(row.company || row.model) && <Text className="text-slate-600">{[row.company, row.model].filter(Boolean).join(' · ')}</Text>}
    {children}
  </View>
}

export function ProductCard({ row, branchId }) {
  const open = path => router.push({ pathname: '/inventory/' + path,
    params: { productId: row.productId, productName: row.name, branchId: branchId || '' } })
  return <Card row={row}>
    <Text className="text-xl font-bold text-teal-700">{row.availableQuantity} available</Text>
    {row.branches.map(b => <View key={b.branchId} className="flex-row gap-2">
      <Text className="flex-1 text-slate-700">{b.branchName}</Text>
      <Text className="font-semibold text-slate-900">{b.availableQuantity} available</Text>
    </View>)}
    <View className="flex-row flex-wrap gap-2">
      {canOpenDirectory(snapshot().session, '/catalog') && <Button title="Product details" onPress={() =>
        router.push({ pathname: '/catalog', params: { productId: row.productId } })} />}
      <Button title="Stock units" onPress={() => open('units')} />
      <Button title="Movements" onPress={() => open('movements')} />
    </View>
  </Card>
}

export function UnitCard({ row, details = false }) {
  return <Card row={row}>
    <Text className="font-semibold text-teal-700">{label(row.status)} · {row.branchName}</Text>
    {row.pendingReturn === true && <Text className="font-semibold text-amber-800">Pending return</Text>}
    <Text selectable>Serial number · {row.serialNumber || '—'}</Text>
    <Text selectable>IMEI · {row.imeis?.join(', ') || '—'}</Text>
    <Text>Received · {date(row.receivedAt)}</Text>
    {details ? <>
      <Text>Returnable · {row.returnable == null ? '—' : row.returnable ? 'Yes' : 'No'}</Text>
      <Text>Source · {label(row.sourceType) || '—'}</Text>
      {Object.entries({ 'Unit ID': row.id, 'Product ID': row.productId, 'Branch ID': row.branchId,
        'Origin branch ID': row.originBranchId, 'Purchase item ID': row.purchaseItemId })
        .map(([key, value]) => <Text selectable key={key}>{key} · {value || '—'}</Text>)}
      <RecordLink kind="purchases" id={row.purchaseId} />
      <Text>Created · {date(row.createdAt)}</Text>
      <Text>Updated · {date(row.updatedAt)}</Text>
      <Button primary title="Movement history" onPress={() => router.push({
        pathname: '/inventory/movements', params: { unitId: row.id },
      })} />
    </> : <Button title="Unit details" onPress={() => router.push({
      pathname: '/inventory/units/[id]', params: { id: row.id },
    })} />}
  </Card>
}

export function MovementCard({ row, branches }) {
  const branch = id => branches.find(b => b.id === id)?.name || id
  return <Card row={row}>
    <Text className="font-semibold text-teal-700">{label(row.movementType)}</Text>
    <Text>{date(row.createdAt)} · {row.branchName || branch(row.branchId)}</Text>
    <Text>{label(row.previousStatus) || '—'} → {label(row.newStatus) || '—'}</Text>
    {!!row.fromBranchId && <Text>From · {branch(row.fromBranchId)}</Text>}
    {!!row.toBranchId && <Text>To · {branch(row.toBranchId)}</Text>}
    <Text selectable>Unit · {row.unitId}</Text>
    {!!row.referenceId && <Text selectable>{label(row.referenceType) || 'Reference'} · {row.referenceId}</Text>}
    {!!row.performedBy && <Text selectable>Performed by · {String(row.performedBy)}</Text>}
  </Card>
}
