import { useRef, useState } from 'react'
import { Alert, Keyboard, Pressable, Text, TextInput, View } from 'react-native'
import { router, usePreventRemove } from 'expo-router'
import { snapshot } from '../../auth/session'
import { businessDate } from '../attendancePolicy'
import { holidayBody } from '../holiday'
import { saveHoliday } from '../services/holidayService'
import { refreshCalendar } from '../refreshCalendar'
import { Choice } from './PolicyChoices'

const input = 'rounded-xl border border-slate-300 bg-white p-3 text-base'

function Calendar({ value, today, choose }) {
  const [month, setMonth] = useState((businessDate(value) && value >= today ? value : today).slice(0, 7))
  const first = new Date(month + '-01')
  const offset = (first.getUTCDay() + 6) % 7
  function adjacent(step) {
    const date = new Date(first)
    date.setUTCMonth(date.getUTCMonth() + step)
    return date.toISOString().slice(0, 7)
  }
  const days = new Date(first)
  days.setUTCMonth(days.getUTCMonth() + 1, 0)
  return <View className="gap-2 rounded-xl bg-white p-2">
    <View className="flex-row items-center justify-between">
      <Choice label="Previous" disabled={month <= today.slice(0, 7)} onPress={() => setMonth(adjacent(-1))} />
      <Text className="font-semibold">{month}</Text>
      <Choice label="Next" disabled={month === '9999-12'} onPress={() => setMonth(adjacent(1))} />
    </View>
    <View className="flex-row flex-wrap">
      {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(day =>
        <Text key={day} style={{ width: '14.28%', textAlign: 'center' }}>{day}</Text>)}
      {Array.from({ length: offset + days.getUTCDate() }, (_, i) => {
        const n = i - offset + 1
        const date = month + '-' + String(n).padStart(2, '0')
        if (n < 1) return <View key={i} style={{ width: '14.28%' }} />
        return <Pressable key={i} accessibilityLabel={date} accessibilityRole="button"
          accessibilityState={{ selected: date === value, disabled: date < today }}
          disabled={date < today} onPress={() => choose(date)}
          style={{ width: '14.28%', paddingVertical: 12, alignItems: 'center' }}>
          <Text className={date < today ? 'text-slate-300' : date === value ? 'font-bold text-teal-700 underline' : 'text-slate-900'}>{n}</Text>
        </Pressable>
      })}
    </View>
  </View>
}

export default function HolidayForm({ today, row, source }) {
  const [initial] = useState(() => row ? { cancellationReason: '' } : {
    name: source?.name ?? '', description: source?.description ?? '', holidayDate: source?.holiday_date ?? '',
  })
  const [form, setForm] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [leaving, setLeaving] = useState(false)
  const lock = useRef(false)
  const dirty = JSON.stringify(initial) !== JSON.stringify(form)
  const allowExit = usePreventRemove(!leaving && (dirty || busy), ({ repeat }) => {
    if (!snapshot().session) return repeat()
    if (lock.current) return
    Alert.alert('Discard changes?', 'Your holiday draft will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { setLeaving(true); repeat() } },
    ])
  })
  function change(key, value) {
    setForm(previous => ({ ...previous, [key]: value }))
    setError('')
  }
  function unlock() {
    lock.current = false
    setBusy(false)
  }
  function review() {
    if (lock.current) return
    Keyboard.dismiss()
    const session = snapshot().session
    let body
    try {
      body = holidayBody(form, today, row)
    } catch (err) {
      return setError(err.message)
    }
    lock.current = true
    setBusy(true)
    setError('')
    const message = row ? row.name + ' · ' + row.holiday_date +
      '\nThis date will lose its holiday designation. The record and reason remain in history. A replacement requires a separate creation.\n' + body.cancellationReason :
      body.name + ' · ' + body.holidayDate + '\nThis date will be a holiday across the organization.'
    Alert.alert(row ? 'Cancel holiday?' : 'Add holiday?', message, [
      { text: 'Go back', style: 'cancel', onPress: unlock },
      { text: row ? 'Cancel holiday' : 'Add holiday', style: row ? 'destructive' : 'default', onPress: async () => {
        if (lock.current !== true || snapshot().session !== session) return
        lock.current = 'saving'
        try {
          await saveHoliday(form, today, row)
        } catch (err) {
          unlock()
          if (snapshot().session !== session) return
          if (err.status === 409) {
            setError((source ? 'The original holiday remains cancelled. ' : '') +
              'Holiday conflict. ' + (err.reason || 'Refresh the calendar and check this date.'))
          }
          else if ([400, 403, 404].includes(err.status)) setError(err.message)
          else setError('Could not confirm this change. Check the calendar before retrying.')
          return
        }
        if (snapshot().session !== session) return
        setLeaving(true)
        allowExit()
        refreshCalendar('holidays')
        if (!row) router.dismissTo('/organization-policies/holidays')
        Alert.alert(row ? 'Holiday cancelled' : 'Holiday added', row?.holiday_date ?? body.holidayDate)
      } },
    ], { cancelable: false })
  }
  return <View className="gap-3">
    {row ? <>
      <Text>To correct a holiday, cancel it first and then create a replacement.</Text>
      <TextInput className={input} placeholder="Required cancellation reason" multiline editable={!busy}
        accessibilityLabel="Cancellation reason" value={form.cancellationReason} onChangeText={v => change('cancellationReason', v)} />
    </> : <>
      <Text>Organization-wide · One active holiday per date. Attendance setup is optional.</Text>
      <TextInput className={input} placeholder="Holiday name" accessibilityLabel="Holiday name" editable={!busy}
        value={form.name} onChangeText={v => change('name', v)} />
      <TextInput className={input} placeholder="Optional description" accessibilityLabel="Description" multiline editable={!busy}
        value={form.description} onChangeText={v => change('description', v)} />
      <TextInput className={input} placeholder="YYYY-MM-DD" accessibilityLabel="Holiday date" editable={!busy}
        value={form.holidayDate} onChangeText={v => change('holidayDate', v)} />
      {!busy && <Calendar value={form.holidayDate} today={today} choose={v => change('holidayDate', v)} />}
    </>}
    {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
    <Choice label={busy ? 'Saving…' : row ? 'Review cancellation' : 'Review holiday'} disabled={busy} selected onPress={review} />
  </View>
}
