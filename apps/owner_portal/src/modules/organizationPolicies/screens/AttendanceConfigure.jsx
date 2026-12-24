import { DraftBar, useFormDraft, useOnReturn } from '../../../drafts/useFormDraft'
import PolicyForm from '../components/PolicyForm'
import { useRef, useState } from 'react'
import { Alert, Keyboard, Text } from 'react-native'
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { useDesignationResource } from '../../designations/useDesignations'
import { refreshCalendar } from '../refreshCalendar'
import { Choice } from '../components/PolicyChoices'
import AttendanceFields from '../components/AttendanceFields'
import { attendancePayload, canManageAttendance, draftFor } from '../attendanceDraft'
import { attendanceContext, publishAttendance } from '../services/attendanceService'

export default function AttendanceConfigure() {
  const { priorId } = useLocalSearchParams()
  const allowed = canManageAttendance(snapshot().session)
  const state = useDesignationResource(allowed ? 'edit' : null, attendanceContext, 'attendance versions')
  useOnReturn(() => { if (allowed) state.reload() })
  if (!allowed) return <Text className="p-5">Attendance management permission required.</Text>
  if (!state.data) return <LoadFeedback state={state} label="Checking attendance versions" />
  if (priorId && priorId !== state.data.open?.id) return <Text className="p-5">This schedule can no longer be edited.</Text>
  return <Editor context={state.data} />
}

function Editor({ context }) {
  const { current, open, rows } = context
  const [editing, setEditing] = useState(!!open)
  const prior = editing ? open ?? null : null
  const editor = useFormDraft(['attendance', prior?.id ?? 'create'], draftFor(current, prior))
  const { values: form, set: setForm } = editor
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [leaving, setLeaving] = useState(false)
  const lock = useRef(false)
  const allowExit = usePreventRemove(!leaving && busy, ({ repeat }) => {
    if (!snapshot().session) repeat()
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
    setEditing(!editing)
    setError('')
  }
  function submit() {
    if (lock.current) return
    Keyboard.dismiss()
    const session = snapshot().session
    if (!canManageAttendance(session)) return setError('Attendance management permission required.')
    let body
    try {
      body = attendancePayload(form, context, prior)
    } catch (err) {
      return setError(err.field ? err : err.message)
    }
    const zoneChange = body.timezone !== current.policy.timezone || (prior && body.timezone !== prior.timezone)
    lock.current = true
    setBusy(true)
    setError('')
    async function save() {
      if (lock.current !== true || snapshot().session !== session) return
      lock.current = 'saving'
      let saved
      try {
        saved = await publishAttendance(form, context, prior)
      } catch (err) {
        unlock()
        if (session !== snapshot().session) return
        if (err.status === 409) {
          refreshCalendar()
          setError('This date may already be covered. Check the date or reopen the schedule to see the latest version.')
        } else if ([400, 403, 404].includes(err.status)) setError(err.message)
        else setError('Could not confirm the save. Check the policy list before trying again.')
        return
      }
      if (session !== snapshot().session) return
      refreshCalendar()
      editor.clear()
      setLeaving(true)
      allowExit()
      router.replace({ pathname: '/organization-policies/attendance/[id]', params: { id: saved.id } })
    }
    if (!zoneChange) return save()
    Alert.alert('Change organization timezone?', 'This affects calendar dates, new transfer schedules and salary start dates. Existing deadlines stay fixed.', [
      { text: 'Keep editing', style: 'cancel', onPress: unlock },
      { text: 'Change timezone', onPress: save },
    ])
  }
  const gap = !current.configured || (current.policy.effective_to &&
    !rows.some(row => row.effective_from === current.policy.effective_to))
  return <PolicyForm busy={busy} error={error} submit={submit} label={prior ? 'Save Changes' : 'Save Policy'}>
    <DraftBar draft={editor} disabled={busy} onDiscard={() => { setError('') }} />
    {open && gap && <Choice disabled={busy} label={prior ? 'Set a schedule for a gap' : 'Edit latest schedule'}
      onPress={switchMode} />}
    <Text className="text-lg font-semibold">{prior ? 'Edit schedule' : 'Create organization schedule'}</Text>
    {prior && <Text>Editing the schedule from {prior.effective_from} creates a new version and preserves history.</Text>}
    {rows.filter(row => row.effective_from > current.effectiveAt).map(row =>
      <Text key={row.id}>Scheduled from {row.effective_from} · {row.timezone}</Text>)}
    <AttendanceFields key={prior?.id ?? 'new'} {...{ form, change, busy, context, prior }} />
  </PolicyForm>
}
