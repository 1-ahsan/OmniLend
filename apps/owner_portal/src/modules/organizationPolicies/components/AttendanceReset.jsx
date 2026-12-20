import { useRef, useState } from 'react'
import { Alert, Keyboard, Text, TextInput, View } from 'react-native'
import { usePreventRemove } from 'expo-router'
import { snapshot } from '../../auth/session'
import { resetDay } from '../attendancePolicy'
import { attendanceResetBody, effectiveAttendance, resetAttendance } from '../services/attendanceService'
import { refreshCalendar } from '../refreshCalendar'
import { Choice } from './PolicyChoices'

export default function AttendanceReset({ current, refreshing }) {
  const [editing, setEditing] = useState(false)
  const [scheduled, setScheduled] = useState('preserve')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const dirty = !!reason || scheduled === 'cancel'
  function discard() {
    setEditing(false)
    setReason('')
    setScheduled('preserve')
    setError('')
  }
  function close(leave) {
    if (lock.current) return
    if (!dirty) return discard()
    Alert.alert('Discard reset changes?', 'Your reason and scheduled version choice will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { discard(); leave?.() } },
    ])
  }
  usePreventRemove(editing && (dirty || busy), ({ repeat }) => {
    if (!snapshot().session) return repeat()
    close(repeat)
  })
  const day = resetDay(current)
  if (!day) return null
  if (!editing) return <Choice label="Reset current schedule" disabled={refreshing} onPress={() => setEditing(true)} />
  const cancel = scheduled === 'cancel'
  const effect = 'Today’s schedule stays in effect until ' + day + ', even if that date is a weekend or holiday. ' +
    (cancel ? 'All scheduled versions will be cancelled.' :
      'A preserved version starting that day takes effect immediately at the boundary. Later versions keep their start dates.')
  const timezone = 'Without a replacement, the schedule becomes unenforced and the timezone returns to Asia/Karachi. ' +
    'A new timezone affects future calendar operations. Existing transfer deadlines, salary timestamps and holidays stay unchanged.'
  function unlock() {
    lock.current = false
    setBusy(false)
  }
  function confirm() {
    if (lock.current || refreshing) return
    Keyboard.dismiss()
    const session = snapshot().session
    let body
    try {
      body = attendanceResetBody({ scheduled, reason })
    } catch (err) {
      return setError(err.message)
    }
    lock.current = true
    setBusy(true)
    setError('')
    Alert.alert(cancel ? 'Reset and cancel all scheduled versions?' : 'Reset current schedule?', effect + '\n\n' + timezone, [
      { text: 'Go back', style: 'cancel', onPress: unlock },
      { text: cancel ? 'Reset and cancel all' : 'Confirm reset', style: 'destructive', onPress: async () => {
        if (lock.current !== true || snapshot().session !== session) return
        lock.current = 'saving'
        try {
          const latest = await effectiveAttendance()
          if (snapshot().session !== session) return
          if (latest.effectiveAt !== current.effectiveAt || latest.policy.id !== current.policy.id ||
            (!latest.policy.reset_mode && latest.policy.effective_to !== current.policy.effective_to)) {
            setError('The schedule or business date changed. Review the refreshed policy.')
            refreshCalendar()
            return
          }
          const result = await resetAttendance(current, body)
          if (snapshot().session !== session) return
          discard()
          refreshCalendar()
          Alert.alert(result.changed ? 'Reset scheduled' : 'Reset already recorded',
            'Effective ' + result.effectiveAt + ' · ' + result.policy.timezone + '\n' +
            (result.configured ? 'A preserved schedule applies.' : 'No enforced schedule.') +
            (result.cancelledPolicyIds.length ? '\nVersions cancelled · ' + result.cancelledPolicyIds.length : ''))
        } catch (err) {
          if (snapshot().session !== session) return
          if (err.status === 409) {
            setError('Reset conflict. ' + (err.reason || 'Review the refreshed policy before retrying.'))
            refreshCalendar()
          } else if ([400, 403, 404].includes(err.status)) setError(err.message)
          else setError('Could not confirm the reset. Refresh or retry with the same options.')
        } finally {
          unlock()
        }
      } },
    ], { cancelable: false })
  }
  return <View className="gap-3 rounded-2xl border border-amber-300 bg-white p-4">
    <Text className="text-lg font-semibold">Reset from {day}</Text>
    <Text>{effect}</Text>
    <Text>{timezone}</Text>
    <Choice label="Preserve scheduled versions" selected={!cancel} disabled={busy} onPress={() => setScheduled('preserve')} />
    <Choice label="Cancel all scheduled versions" selected={cancel} disabled={busy} onPress={() => setScheduled('cancel')} />
    <TextInput accessibilityLabel="Reset reason" placeholder="Optional reason (up to 500 characters)" multiline
      className="rounded-xl border border-slate-300 p-3" editable={!busy} value={reason} onChangeText={setReason} />
    {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
    <Choice label={busy ? 'Checking reset…' : 'Review reset'} selected disabled={busy || refreshing} onPress={confirm} />
    <Choice label="Keep current schedule" disabled={busy} onPress={() => close()} />
  </View>
}
