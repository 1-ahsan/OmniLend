import { useRef, useState } from 'react'
import { Alert, Keyboard, ScrollView, Text, TextInput, View } from 'react-native'
import { usePreventRemove } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { useDesignationResource } from '../../designations/useDesignations'
import { capacityResetPayload } from '../managerCapacity'
import { capacityPreview, effectiveCapacity, resetCapacity, resetError } from '../services/managerCapacityService'
import { Choice } from './PolicyChoices'
import { policyTime } from './PolicyCard'

export default function CapacityReset({ row, name, zone, close }) {
  const scope = row.branch_id ?? 'default'
  const branch = !!row.branch_id
  const target = branch ? name ?? scope : 'Organization default'
  const current = useDesignationResource(scope, effectiveCapacity, 'the current capacity')
  const parent = useDesignationResource(branch ? 'default' : null, effectiveCapacity, 'the organization default')
  const usage = useDesignationResource(scope, capacityPreview, 'active manager usage')
  const [reason, setReason] = useState('')
  const [scheduled, setScheduled] = useState('preserve')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(null)
  const cancel = scheduled === 'cancel'
  const limit = parent.data?.policy.max_active_managers
  const conflict = branch && Number.isInteger(limit) && usage.data?.[0]?.active > limit
  const stale = current.data && current.data.policy.id !== row.id
  const resources = branch ? [current, parent, usage] : [current, usage]
  const blocked = busy || !current.data || stale || conflict || (branch && !parent.data) ||
    resources.some(state => state.loading || state.refreshing)
  const fallback = branch
    ? parent.data && parent.data.label + ' · ' + (limit ?? 'Unlimited')
    : 'System default · Unlimited'
  const schedule = cancel ? 'Cancel all later versions in this scope. This cannot be undone.'
    : 'Preserved versions may take effect on their scheduled dates.'

  function refresh() {
    resources.forEach(state => state.reload())
  }

  function dismiss() {
    if (lock.current) return
    if (!reason && !cancel) return close()
    Alert.alert('Discard reset changes?', 'Your reason and selection will be lost.', [
      { text: 'Keep editing', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: () => close() },
    ])
  }
  usePreventRemove(true, ({ repeat }) => {
    if (!snapshot().session) return repeat()
    dismiss()
  })

  function unlock() {
    lock.current = null
    setBusy(false)
  }

  function review() {
    if (blocked || lock.current) return
    Keyboard.dismiss()
    const session = snapshot().session
    let body
    try {
      body = capacityResetPayload({ scheduled, reason })
    } catch (err) {
      setError(err.message)
      return
    }
    setError('')
    setBusy(true)
    lock.current = 'confirm'
    const summary = [target, 'Current capacity · ' + row.max_active_managers, 'Expected fallback · ' + fallback,
      schedule, body.reason, 'Immediate reset. Manager assignments stay unchanged.'].filter(Boolean).join('\n')
    Alert.alert(cancel ? 'Reset and cancel scheduled versions?' : 'Reset manager capacity?', summary, [
      { text: 'Go back', style: 'cancel', onPress: unlock },
      { text: cancel ? 'Reset and cancel all' : 'Reset now', style: 'destructive', onPress: async () => {
        if (lock.current !== 'confirm' || session !== snapshot().session) return
        lock.current = 'submit'
        let result
        try {
          result = await resetCapacity(scope, current.data, body, cancel)
        } catch (err) {
          unlock()
          if (session !== snapshot().session || err.status === 401) return
          setError(resetError(err))
          refresh()
          return
        }
        if (session !== snapshot().session) return
        close(scope)
        Alert.alert(result.changed ? 'Manager capacity reset' : 'Reset already applied',
          [result.label, 'Effective capacity · ' + (result.policy.max_active_managers ?? 'Unlimited'),
            'Versions cancelled by this request · ' + result.cancelledPolicyIds.length].join('\n'))
      } },
    ], { cancelable: false })
  }

  return <ScrollView className="bg-slate-50" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
    <View className="gap-3 p-5 pb-12">
      <Text accessibilityRole="header" className="text-xl font-bold text-slate-900">Reset · {target}</Text>
      <LoadFeedback state={current} label="Checking current capacity" />
      {branch && <LoadFeedback state={parent} label="Checking organization default" />}
      {stale && <Text accessibilityRole="alert">This version is no longer current. Close the form to review the latest policies.</Text>}
      <View className="gap-2 rounded-xl bg-teal-50 p-4">
        <Text>Selected capacity · {row.max_active_managers}</Text>
        {!!fallback && <Text>Expected fallback · {fallback}</Text>}
        <Text>{branch ? 'This branch will inherit the organization default, or the system default if none applies.'
          : 'The system default will apply to inheriting branches. Existing branch overrides stay in place.'}</Text>
        <LoadFeedback state={usage} label="Checking active assignments" />
        {usage.error && <Text>Usage unavailable. The server checks staffing at reset.</Text>}
        {usage.data?.map(item => <Text key={item.id}>{item.name ?? target} · Active assigned managers · {item.active}</Text>)}
        {conflict && <Text accessibilityRole="alert" className="text-red-700">
          The inherited limit is below current staffing. Review the organization default or staffing before resetting.
        </Text>}
        <Choice label="Refresh capacity and staffing" onPress={refresh} disabled={busy} />
      </View>
      <Text>The reset applies immediately. Assignments and prior versions are preserved. Subscription restrictions still apply.</Text>
      {current.data?.policy.effective_to && <Text>Current version ends · {policyTime(current.data.policy.effective_to, zone)}</Text>}
      <Choice label="Preserve scheduled versions" selected={!cancel} disabled={busy} onPress={() => setScheduled('preserve')} />
      <Choice label="Cancel scheduled versions" selected={cancel} disabled={busy} onPress={() => setScheduled('cancel')} />
      <Text className={cancel ? 'text-red-700' : 'text-slate-700'}>{schedule}</Text>
      <Text>Reason · Optional, up to 500 characters</Text>
      <TextInput accessibilityLabel="Reset reason" multiline editable={!busy} value={reason} onChangeText={setReason}
        className="rounded-xl border border-slate-300 bg-white p-3" />
      {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
      <Choice label={busy ? 'Please wait…' : 'Review reset'} selected disabled={!!blocked} onPress={review} />
      <Choice label="Close and review policies" disabled={busy} onPress={dismiss} />
    </View>
  </ScrollView>
}
