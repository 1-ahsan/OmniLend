import { useRef, useState } from 'react'
import { Alert, Keyboard, ScrollView, Text, View } from 'react-native'
import { router, usePreventRemove } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { useDesignationResource } from '../../designations/useDesignations'
import { refreshCalendar } from '../refreshCalendar'
import { Choice } from '../components/PolicyChoices'
import AttendanceFields from '../components/AttendanceFields'
import { attendancePayload, canManageAttendance, draftFor } from '../attendanceDraft'
import { schedule } from '../attendancePolicy'
import { attendanceContext, publishAttendance } from '../services/attendanceService'

function summary(row) {
  return row.id ? [row.timezone, ...schedule(row)].join('\n') : 'No enforced schedule · ' + row.timezone
}

export default function AttendanceConfigure() {
  const allowed = canManageAttendance(snapshot().session)
  const state = useDesignationResource(allowed ? 'edit' : null, attendanceContext, 'attendance versions')
  if (!allowed) return <Text className="p-5">Attendance management permission required.</Text>
  if (!state.data) return <LoadFeedback state={state} label="Checking attendance versions" />
  return <Editor context={state.data} />
}

function Editor({ context }) {
  const { current, open, rows } = context
  const [prior, setPrior] = useState(open ?? null)
  const [form, setForm] = useState(() => draftFor(current, prior))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [leaving, setLeaving] = useState(false)
  const lock = useRef(false)
  const dirty = JSON.stringify(form) !== JSON.stringify(draftFor(current, prior))
  const allowExit = usePreventRemove(!leaving && (dirty || busy), ({ repeat }) => {
    if (!snapshot().session) return repeat()
    if (lock.current) return
    Alert.alert('Discard attendance changes?', 'Your draft will be lost.', [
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
  function switchMode() {
    const next = prior ? null : open
    function resetDraft() {
      setPrior(next)
      setForm(draftFor(current, next))
      setError('')
    }
    if (!dirty) return resetDraft()
    Alert.alert('Switch schedule?', 'Switching will discard this draft.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard and switch', style: 'destructive', onPress: resetDraft },
    ])
  }
  function review() {
    if (lock.current) return
    Keyboard.dismiss()
    const session = snapshot().session
    if (!canManageAttendance(session)) return setError('Attendance management permission required.')
    let body
    try {
      body = attendancePayload(form, context, prior)
    } catch (err) {
      return setError(err.message)
    }
    const zoneChange = body.timezone !== current.policy.timezone || (prior && body.timezone !== prior.timezone)
    const proposal = summary({ id: 'draft', timezone: body.timezone, office_start: body.officeStart,
      office_end: body.officeEnd, working_days: body.workingDays, grace_minutes: body.graceMinutes })
    const following = rows.filter(row => row.effective_from > body.effectiveFrom).at(-1)
    const message = [
      'Current · ' + current.effectiveAt, summary(current.policy),
      ...(prior && prior.id !== current.policy.id ? ['Scheduled · ' + prior.effective_from, summary(prior)] : []),
      'Proposed · ' + body.effectiveFrom, proposal,
      following && 'This schedule ends when the next version starts on ' + following.effective_from + '.',
      zoneChange && 'Timezone change affects tenant calendar dates, new transfer schedules and date-only salary inputs. Existing transfer deadlines and salary timestamps stay fixed.',
    ].filter(Boolean).join('\n')
    lock.current = true
    setBusy(true)
    setError('')
    Alert.alert(zoneChange ? 'Confirm timezone change' : 'Confirm attendance schedule', message, [
      { text: 'Edit', style: 'cancel', onPress: unlock },
      { text: zoneChange ? 'Change timezone and publish' : 'Publish', onPress: async () => {
        if (lock.current !== true || snapshot().session !== session) return
        lock.current = 'saving'
        try {
          await publishAttendance(form, context, prior)
        } catch (err) {
          unlock()
          if (session !== snapshot().session) return
          if (err.status === 409) {
            refreshCalendar()
            setError('Date or version conflict. ' + (err.reason || 'This date may already be covered.') +
              ' Check the date or reopen configuration to load the latest version.')
          } else if ([400, 403, 404].includes(err.status)) setError(err.message)
          else setError('Could not confirm publication. Check stored policies before retrying.')
          return
        }
        if (session !== snapshot().session) return
        refreshCalendar()
        setLeaving(true)
        allowExit()
        router.dismissTo('/organization-policies/attendance')
        Alert.alert('Attendance policy published', 'Effective ' + body.effectiveFrom + ' · ' + body.timezone)
      } },
    ], { cancelable: false })
  }
  const gap = !current.configured || (current.policy.effective_to &&
    !rows.some(row => row.effective_from === current.policy.effective_to))
  return <ScrollView className="bg-slate-50" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
    <View className="gap-3 p-5 pb-12">
      <Text>Configuration is optional. Office hours and working days define the organization schedule. Holidays are managed independently. This policy adds no automatic salary deductions or payroll penalties.</Text>
      <Text className="font-semibold">Current · {current.effectiveAt}</Text>
      <Text>{summary(current.policy)}</Text>
      {open && gap && <Choice disabled={busy} label={prior ? 'Configure an uncovered date' : 'Update latest version'}
        onPress={switchMode} />}
      <Text className="text-lg font-semibold">{prior ? 'Publish a successor' : 'Create organization schedule'}</Text>
      {prior && <Text>Updating the open version from {prior.effective_from} creates a new version and preserves history.</Text>}
      {rows.filter(row => row.effective_from > current.effectiveAt).map(row =>
        <Text key={row.id}>Scheduled from {row.effective_from} · {row.timezone}</Text>)}
      <AttendanceFields key={prior?.id ?? 'new'} {...{ form, change, busy, context, prior }} />
      {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
      <Choice label={busy ? 'Publishing…' : 'Review schedule'} selected disabled={busy} onPress={review} />
    </View>
  </ScrollView>
}
