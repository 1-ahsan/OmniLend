import { FieldError } from './PolicyForm'
import { Text, TextInput, View } from 'react-native'
import LoadFeedback from '../../../components/LoadFeedback'
import { Choice } from './PolicyChoices'

export default function SalaryFields({ form, change, busy, timezone, dateOnly = false }) {
  const scheduled = form.timing === 'date'
  function field(key, label) {
    return <View className="gap-2">
      <Text className="font-semibold">{label}</Text>
      <TextInput accessibilityLabel={label} value={form[key]} editable={!busy} onChangeText={value => change(key, value)}
        keyboardType={key === 'date' ? 'default' : 'decimal-pad'} placeholder={key === 'date' ? 'YYYY-MM-DD' : 'Enter amount'}
        className="rounded-xl border border-slate-300 bg-white p-3 text-base" />
      <FieldError name={key} />
    </View>
  }

  return <>
    {field('minSalary', 'Minimum salary')}
    {field('maxSalary', 'Maximum salary')}
    <Text>Enter amounts from 0 to 9,999,999,999.99 with up to two decimal places.</Text>
    <Text className="font-semibold">Effective date</Text>
    <LoadFeedback state={timezone} label="Loading organization timezone" />
    {timezone.data && <Text>Timezone · {timezone.data}</Text>}
    <View className="flex-row flex-wrap gap-2">
      <Choice label="Immediately" selected={!scheduled} disabled={busy || dateOnly} onPress={() => change('timing', 'now')} />
      <Choice label="Specific date" selected={scheduled} disabled={busy} onPress={() => change('timing', 'date')} />
    </View>
    {scheduled && <>{field('date', 'Effective date')}<Text>Scheduled dates start at midnight in the organization timezone.</Text></>}
    <Text>Existing salaries stay unchanged.</Text>
  </>
}
