import { useRef, useState } from 'react'
import { Alert, Keyboard, Text, TextInput, View } from 'react-native'
import { router, usePreventRemove } from 'expo-router'
import { snapshot } from '../../auth/session'
import { resetPayload, salaryRange, successorPayload, versionActions } from '../salaryPolicy'
import { creationError, publishPolicy, resetPolicy } from '../services/salaryService'
import { Choice } from './PolicyChoices'
import SalaryFields from './SalaryFields'

export default function VersionActions({ item, timezone, refresh, mode, setMode }) {
  const { row, applicable } = item
  const actions = versionActions(row, applicable)
  const [form, setForm] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [leaving, setLeaving] = useState(false)
  const lock = useRef(false)
  const reset = mode === 'reset'
  const cancel = reset && form.scheduled === 'cancel'
  const scope = item.designation ? [item.designation.name, item.branchName].filter(Boolean).join(' · ') : 'Organization-wide default'
  const fallback = row.designation_id
    ? 'The organization default applies if available, otherwise the system default applies.'
    : 'The system default applies. Designation overrides stay in place.'
  const schedule = cancel ? 'Cancel ALL later versions in this scope. This cannot be undone.'
    : 'Preserved versions can take effect on their scheduled dates.'
  const initial = { minSalary: String(row.min_salary), maxSalary: String(row.max_salary ?? ''),
    timing: actions.scheduled ? 'date' : 'now', date: '', scheduled: 'preserve', reason: '' }
  const dirty = mode && Object.keys(initial).some(key => form[key] !== initial[key])

  function discard(exit) {
    if (lock.current) return
    if (!dirty) return exit()
    Alert.alert('Discard changes?', 'Your unsaved changes will be lost.', [
      { text: 'Keep editing', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: exit },
    ])
  }

  const allowExit = usePreventRemove(!leaving && !!(dirty || busy), ({ repeat }) => {
    if (!snapshot().session) return repeat()
    discard(() => { setLeaving(true); repeat() })
  })

  function open(action) {
    setForm(initial)
    setError('')
    setMode(action)
  }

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
    const draft = { ...form, timezone: timezone.data }
    let summary
    try {
      if (reset) {
        const body = resetPayload(draft)
        summary = [scope, 'Reset immediately', fallback, schedule, body.reason].filter(Boolean)
      } else {
        const body = successorPayload(draft)
        if (body.effectiveFrom && !timezone.data) throw new Error('Load the tenant timezone before scheduling.')
        summary = [scope, 'Existing range · ' + salaryRange(row), 'Proposed range · ' + body.minSalary + ' – ' + body.maxSalary,
          body.effectiveFrom ? body.effectiveFrom + ' at midnight in ' + timezone.data : 'Immediately']
      }
    } catch (err) {
      setError(err.message)
      return
    }
    lock.current = 'confirm'
    setBusy(true)
    setError('')
    const title = cancel ? 'Reset and cancel scheduled versions?' : reset ? 'Reset salary policy?' : 'Publish successor?'
    Alert.alert(title, [...summary, 'Existing salaries and policy history are preserved.'].join('\n'), [
      { text: 'Go back', style: 'cancel', onPress: unlock },
      { text: cancel ? 'Reset and cancel all' : reset ? 'Reset now' : 'Publish', style: reset ? 'destructive' : 'default',
        onPress: async () => {
          if (lock.current !== 'confirm' || session !== snapshot().session) return
          lock.current = 'submit'
          let result
          try {
            result = reset ? await resetPolicy(row, applicable, draft, cancel) : await publishPolicy(row, draft)
          } catch (err) {
            unlock()
            if (session !== snapshot().session || err.status === 401) return
            setError(err.status === 409
              ? 'The version changed, already has a successor, or the start date conflicts. Review the date or close this form and refresh.'
              : creationError(err))
            if (!reset) timezone.reload()
            return
          }
          if (session !== snapshot().session) return
          setLeaving(true)
          allowExit()
          router.dismissTo('/organization-policies/salary')
          if (reset) {
            Alert.alert(result.changed ? 'Policy reset' : 'Reset already applied',
              [result.label, salaryRange(result.row), 'Scheduled versions cancelled · ' + result.cancelledPolicyIds.length].join('\n'))
          } else Alert.alert('Successor published', summary.join('\n'))
        } },
    ], { cancelable: false })
  }

  if (!mode) return <>
    {actions.publish && <Choice label="Publish replacement" selected onPress={() => open('update')} />}
    {actions.reset && <Choice label="Reset policy" onPress={() => open('reset')} />}
    {!actions.publish && actions.reset && <Text>A successor is already scheduled. This version cannot be replaced.</Text>}
    {!actions.publish && !actions.reset && <Text>This version is read-only.</Text>}
  </>
  return <View className="gap-3 rounded-xl bg-white p-4">
    <Text className="font-semibold">{scope} · Fixed scope</Text>
    {reset ? <>
      <Text>Reset takes effect immediately. {fallback}</Text>
      <Text>Existing employee salaries and historical records stay unchanged.</Text>
      <Choice label="Preserve scheduled versions" disabled={busy} selected={!cancel} onPress={() => change('scheduled', 'preserve')} />
      <Choice label="Cancel scheduled versions" disabled={busy} selected={cancel} onPress={() => change('scheduled', 'cancel')} />
      <Text className={cancel ? 'text-red-700' : 'text-slate-700'}>{schedule}</Text>
      <Text>Reason · Optional, up to 500 characters</Text>
      <TextInput accessibilityLabel="Reset reason" multiline editable={!busy} value={form.reason}
        onChangeText={value => change('reason', value)} className="rounded-xl border border-slate-300 p-3" />
    </> : <>
      <Text>Publishing creates a successor and closes this version at the new start time. Earlier records stay unchanged.</Text>
      {actions.scheduled && <Text>Choose a date after this scheduled version starts.</Text>}
      <SalaryFields form={form} change={change} busy={busy} timezone={timezone} dateOnly={actions.scheduled} />
    </>}
    {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
    <Choice label={busy ? 'Please wait…' : reset ? 'Review reset' : 'Review replacement'} selected
      disabled={busy || (!reset && form.timing === 'date' && (!timezone.data || timezone.refreshing))} onPress={review} />
    <Choice label="Close form" disabled={busy} onPress={() => discard(() => { setMode(null); refresh() })} />
  </View>
}
