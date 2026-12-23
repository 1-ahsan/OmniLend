import DatePicker from '../../../components/DatePicker'
import PolicyForm, { FieldError } from './PolicyForm'
import { useRef, useState } from 'react'
import { Alert, Keyboard, Text, TextInput } from 'react-native'
import { router, usePreventRemove } from 'expo-router'
import { snapshot } from '../../auth/session'
import { holidayBody } from '../holiday'
import { saveHoliday } from '../services/holidayService'
import { refreshCalendar } from '../refreshCalendar'

const input = 'rounded-xl border border-slate-300 bg-white p-3 text-base'

export default function HolidayForm({ today, row, source, close }) {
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
  function submit() {
    if (lock.current) return
    Keyboard.dismiss()
    const session = snapshot().session
    let body
    try {
      body = holidayBody(form, today, row)
    } catch (err) {
      return setError(err.field ? err : err.message)
    }
    lock.current = true
    setBusy(true)
    setError('')
    async function save() {
      if (lock.current !== true || snapshot().session !== session) return
      lock.current = 'saving'
      let saved
      try {
        saved = await saveHoliday(form, today, row)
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
      if (!row) router.replace({ pathname: '/organization-policies/holiday-details', params: { id: saved.id } })
      else close()
    }
    if (!row) return save()
    Alert.alert('Cancel holiday?', row.name + ' · ' + row.holiday_date + '\n' + body.cancellationReason, [
      { text: 'Go back', style: 'cancel', onPress: unlock },
      { text: 'Cancel holiday', style: 'destructive', onPress: save },
    ])
  }
  return <PolicyForm busy={busy} error={error} submit={submit} cancel={row ? () => {
    if (!dirty) return close()
    Alert.alert('Discard cancellation reason?', '', [{ text: 'Keep editing' }, { text: 'Discard', onPress: close }])
  } : undefined} label={row ? 'Cancel Holiday' : 'Save Holiday'}>
    {row ? <>
      <Text>Cancel {row.name} · {row.holiday_date}</Text>
      <TextInput className={input} placeholder="Required cancellation reason" multiline editable={!busy}
        accessibilityLabel="Cancellation reason" value={form.cancellationReason} onChangeText={v => change('cancellationReason', v)} />
      <FieldError name="cancellation reason" />
    </> : <>
      <Text>One organization-wide holiday per date.</Text>
      <Text className="font-semibold">Holiday name</Text>
      <TextInput className={input} placeholder="Holiday name" accessibilityLabel="Holiday name" editable={!busy}
        value={form.name} onChangeText={v => change('name', v)} />
      <FieldError name="name" />
      <Text className="font-semibold">Description (optional)</Text>
      <TextInput className={input} placeholder="Optional description" accessibilityLabel="Description" multiline editable={!busy}
        value={form.description} onChangeText={v => change('description', v)} />
      <FieldError name="description" />
      <Text className="font-semibold">Holiday date</Text>
      <DatePicker label="Holiday date" required minimum={today} disabled={busy} value={form.holidayDate}
        onChange={v => change('holidayDate', v)} />
      <FieldError name="holidayDate" />
    </>}
  </PolicyForm>
}
