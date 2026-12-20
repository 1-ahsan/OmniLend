import { useState } from 'react'
import { Text, TextInput, View } from 'react-native'
import { Choice } from './PolicyChoices'
import { zones } from '../timezones'
import { businessDate } from '../attendancePolicy'
import { localDay } from '../attendanceDraft'

const input = 'rounded-xl border border-slate-300 bg-white p-3 text-base'
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

function OfficeTime({ label, value, change, busy }) {
  const [hour, setHour] = useState(null)
  return <>
    <Text className="font-semibold">{label} · 24-hour time</Text>
    <Choice label={value || 'Choose time'} disabled={busy} onPress={() => setHour(hour === null ? '' : null)} />
    {hour !== null && <>
      <Text>{hour ? 'Choose minutes for ' + hour + ':__' : 'Choose hour'}</Text>
      <View className="flex-row flex-wrap gap-2">
        {Array.from({ length: hour ? 60 : 24 }, (_, i) => {
          const n = String(i).padStart(2, '0')
          return <Choice key={n} label={n} disabled={busy} onPress={() => {
            if (!hour) return setHour(n)
            change(hour + ':' + n)
            setHour(null)
          }} />
        })}
      </View>
    </>}
  </>
}

export default function AttendanceFields({ form, change, busy, context, prior }) {
  const [search, setSearch] = useState(null)
  const { timezone, workingDays, effectiveFrom } = form
  const matches = search === null ? [] : [...new Set(['UTC', timezone, ...zones])]
    .filter(zone => zone.toLowerCase().replaceAll('_', ' ').includes(search.trim().toLowerCase().replaceAll('_', ' ')))
  const today = localDay(timezone, context.instant)
  const minimum = prior ? [today, context.current.effectiveAt, prior.effective_from].filter(Boolean).sort().pop() : today
  const first = minimum && new Date(Date.parse(minimum) + (prior ? 86400000 : 0)).toISOString().slice(0, 10)
  return <>
    <OfficeTime label="Office start" value={form.officeStart} busy={busy} change={v => change('officeStart', v)} />
    <OfficeTime label="Office end" value={form.officeEnd} busy={busy} change={v => change('officeEnd', v)} />
    <Text className="font-semibold">Working days</Text>
    <View className="flex-row flex-wrap gap-2">
      {weekdays.map((name, i) => {
        const n = i + 1
        const selected = workingDays.includes(n)
        return <Choice key={name} label={name} selected={selected} disabled={busy}
          onPress={() => change('workingDays', selected ? workingDays.filter(day => day !== n) : [...workingDays, n])} />
      })}
    </View>
    <Text className="font-semibold">Grace period in minutes</Text>
    <Text>Grace starts at opening and must end before closing. Enter 0 for no grace.</Text>
    <TextInput className={input} accessibilityLabel="Grace minutes" keyboardType="number-pad" editable={!busy}
      value={form.graceMinutes} onChangeText={v => change('graceMinutes', v)} />
    <Text className="font-semibold">Tenant timezone</Text>
    <Choice label={timezone + ' · Change'} disabled={busy} onPress={() => setSearch(search === null ? '' : null)} />
    {search !== null && <>
      <TextInput className={input} placeholder="Search city or timezone" autoCapitalize="none" editable={!busy}
        value={search} onChangeText={setSearch} />
      {matches.slice(0, 8).map(zone => <Choice key={zone} label={zone} disabled={busy}
        onPress={() => { change('timezone', zone); setSearch(null) }} />)}
      {matches.length > 8 && <Text>Type more to narrow the results.</Text>}
      {!matches.length && <Text>No matching timezone.</Text>}
    </>}
    <Text className="font-semibold">Effective date · {timezone}</Text>
    <Text>{prior ? 'Choose a later date than the open version and today in both zones.' : 'Choose today or later in the selected timezone.'}</Text>
    <TextInput className={input} accessibilityLabel="Effective date" placeholder="YYYY-MM-DD" editable={!busy}
      value={effectiveFrom} onChangeText={v => change('effectiveFrom', v)} />
    <View className="flex-row flex-wrap gap-2">
      {first && businessDate(first) && <Choice label={'Use ' + first} disabled={busy} onPress={() => change('effectiveFrom', first)} />}
      {businessDate(effectiveFrom) && ['Previous day', 'Next day'].map((label, i) => {
        const date = new Date(Date.parse(effectiveFrom) + (i ? 1 : -1) * 86400000).toISOString().slice(0, 10)
        return <Choice key={label} label={label} disabled={busy || !businessDate(date) || (!!first && date < first)}
          onPress={() => change('effectiveFrom', date)} />
      })}
    </View>
  </>
}
