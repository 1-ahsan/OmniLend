import { useRef, useState } from 'react'
import { Alert, Keyboard, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { useDesignationResource } from '../../designations/useDesignations'
import { Choice, Picker, designationLabel } from '../components/PolicyChoices'
import { Applicable } from '../components/PolicyCard'
import SalaryFields from '../components/SalaryFields'
import { canManageSalary, salaryPayload } from '../salaryPolicy'
import { canConfigure, createPolicy, creationError, directory, effectivePolicy, tenantTimezone } from '../services/salaryService'

export default function SalaryCreate() {
  const { designationId } = useLocalSearchParams()
  const initial = designationId == null ? 'default' : 'designation'
  const [form, setForm] = useState({ scope: initial, designationId, minSalary: '', maxSalary: '', timing: 'now', date: '' })
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const specific = form.scope === 'designation'
  const scheduled = form.timing === 'date'
  const catalog = useDesignationResource(specific ? 'directory' : null, directory, 'active designations')
  const item = specific && catalog.data?.names.get(form.designationId)
  const selected = item?.is_active === true ? item : null
  const timezone = useDesignationResource('timezone', tenantTimezone, 'the tenant timezone', 'attendance')
  const current = useDesignationResource(specific ? selected?.id : 'default', effectivePolicy, 'the effective salary policy')
  const occupied = current.data && !canConfigure(form.scope, current.data)
  const dirty = form.scope !== initial || form.designationId !== designationId || scheduled ||
    !!(form.minSalary || form.maxSalary || form.date)
  const allowExit = usePreventRemove(!leaving && (dirty || busy), ({ repeat }) => {
    if (!snapshot().session) return repeat()
    if (lock.current) return
    Alert.alert('Discard changes?', 'Your unsaved salary policy will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { setLeaving(true); repeat() } },
    ])
  })

  function change(key, value) {
    if (key === 'scope') setPicking(false)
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
    if (!session) return
    const draft = { ...form, timezone: timezone.data }
    let body
    try {
      if (specific && !selected) throw new Error('Choose an active designation.')
      body = salaryPayload(draft)
      if (scheduled && !timezone.data) throw new Error('Load the tenant timezone before choosing a date.')
      if (!scheduled && occupied) throw new Error('This scope already has a policy in effect.')
    } catch (err) {
      setError(err.message)
      return
    }
    lock.current = true
    setBusy(true)
    setError('')
    const target = specific ? designationLabel(selected, catalog.data) : 'Organization-wide default'
    const when = scheduled ? body.effectiveFrom + ' at midnight in ' + timezone.data : 'Immediately'
    Alert.alert('Create salary policy?', [target, body.minSalary + ' – ' + body.maxSalary, when,
      'Existing salaries will stay unchanged.'].join('\n'), [
      { text: 'Cancel', style: 'cancel', onPress: unlock },
      { text: 'Create', onPress: async () => {
        if (lock.current !== true || session !== snapshot().session) return
        lock.current = 'submitting'
        try {
          await createPolicy(draft)
        } catch (err) {
          unlock()
          if (session !== snapshot().session || err.status === 401) return
          setError(creationError(err))
          current.reload()
          timezone.reload()
          if (specific) catalog.reload()
          return
        }
        if (session !== snapshot().session) return
        setLeaving(true)
        allowExit()
        router.dismissTo('/organization-policies/salary')
        Alert.alert('Salary policy created', target + '\n' + when)
      } },
    ], { cancelable: false })
  }

  if (!canManageSalary(snapshot().session)) return <Text className="p-5">Salary management permission required.</Text>
  return <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
      <View className="gap-3 p-5 pb-12">
        <Text>Configuration is optional. The organization default applies unless a designation has its own override.</Text>
        <Text className="font-semibold">Policy scope</Text>
        <Choice label="Organization-wide default" selected={!specific} disabled={busy} onPress={() => change('scope', 'default')} />
        <Choice label="Designation-specific override" selected={specific} disabled={busy} onPress={() => change('scope', 'designation')} />
        {specific && <>
          <LoadFeedback state={catalog} label="Loading designations" />
          {selected && <Choice label={designationLabel(selected, catalog.data) + ' · Change'} disabled={busy} onPress={() => setPicking(!picking)} />}
          {catalog.data && form.designationId && !selected && <Text role="alert">This designation is no longer active or available.</Text>}
          {catalog.data && (!selected || picking) && <Picker activeOnly catalog={catalog.data} disabled={busy}
            choose={id => { change('designationId', id); setPicking(false) }} />}
        </>}
        {(!specific || selected) && <>
          <LoadFeedback state={current} label="Checking current policy" />
          {current.data && <Applicable data={current.data} zone={timezone.data} />}
          {occupied && <Text>This scope already has a policy. New policies can only start in an uncovered period.</Text>}
        </>}
        <SalaryFields form={form} change={change} busy={busy} timezone={timezone} />
        {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
        <Choice label={busy ? 'Please wait…' : 'Review policy'} selected onPress={review}
          disabled={busy || !current.data || current.refreshing || (specific && (!selected || catalog.refreshing || picking)) ||
            (scheduled ? !timezone.data || timezone.refreshing : !!occupied)} />
      </View>
    </ScrollView>
  </SafeAreaView>
}
