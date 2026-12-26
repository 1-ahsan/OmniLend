import { Text } from 'react-native'
import { router } from 'expo-router'
import { snapshot } from '../auth/session'
import { validId } from '../branches/services/branchService'
import { permitted } from './service'

export default function RecordLink({ kind, id, title }) {
  if (!id) return null
  const reference = (kind === 'purchases' ? 'Purchase' : kind === 'purchase-returns' ? 'Purchase return' : 'Payment') + ' · ' + id
  if (!validId(id) || !permitted(snapshot().session, kind)) return <Text selectable>{reference}</Text>
  return <Text accessibilityRole="link" className="py-2 font-semibold text-teal-700 underline"
    onPress={() => router.push({ pathname: '/' + kind + '/[id]', params: { id } })}>{title || reference}</Text>
}
