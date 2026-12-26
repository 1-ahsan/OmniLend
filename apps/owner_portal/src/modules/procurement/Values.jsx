import { Text, View } from 'react-native'
import { label } from '../inventory/components/StockCards'
import { amount } from '../vendors/services/vendorService'

export default function Values({ data }) {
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
