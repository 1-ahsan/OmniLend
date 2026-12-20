import { useRef, useState } from 'react'
import { Alert, Keyboard, Text, TextInput, View } from 'react-native'
import { usePreventRemove } from 'expo-router'
import { snapshot } from '../../auth/session'
import { refreshResource } from '../../designations/useDesignations'
import { lifecyclePlan, nextBonusDay, resetChoices } from '../bonusLifecycle'
import { bonusVersion } from '../bonusPolicy'
import { changeBonus } from '../services/bonusLifecycleService'
import { Choice, designationLabel } from './PolicyChoices'

const input = 'rounded-xl border border-slate-300 bg-white p-3'
const empty = { effectiveTo: '', scheduled: 'preserve', reason: '' }

export default function BonusLifecycle({ row, family, today, catalog, refreshing, complete }) {
  const [action, setAction] = useState('')
  const [form, setForm] = useState(empty)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const dirty = !!(form.reason || form.effectiveTo || form.scheduled === 'cancel')
  function clear() {
    setAction('')
    setError('')
    setForm(empty)
  }
  function close(repeat) {
    if (lock.current) return
    if (!dirty) return clear()
    Alert.alert('Discard changes?', 'Your unsaved options will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { clear(); repeat?.() } },
    ])
  }
  usePreventRemove(!!action && (dirty || busy), ({ repeat }) => {
    if (!snapshot().session) return repeat()
    close(repeat)
  })
  const status = bonusVersion(row, today)
  if (!['Current', 'Scheduled'].includes(status)) return null
  const tomorrow = nextBonusDay(today)
  const scheduled = status === 'Scheduled'
  const earliest = scheduled ? row.effective_from : tomorrow
  const latest = family[0].id === row.id && !row.discontinued_at && (!row.effective_to || earliest < row.effective_to)
  const live = family.filter(item => ['Scheduled', 'Current'].includes(bonusVersion(item, today)))
  const choices = resetChoices(row, live, today)
  const current = live.find(item => item.effective_from <= today)
  const reset = action === 'reset'
  const cancel = form.scheduled === 'cancel'
  function names(item) {
    return item.designation_ids.map(id => catalog.names.has(id) ? designationLabel(catalog.names.get(id), catalog) : id).join('\n')
  }
  const scope = (reset ? live : [row]).map(item =>
    item.name + ' · From ' + item.effective_from + '\n' + names(item)).join('\n\n')
  const effect = reset ? [
    'Reset applies across this family from ' + tomorrow + '. Other families remain unchanged.',
    current && 'The current version remains applicable through ' + today + '.',
    cancel ? 'Every scheduled version in this family will be cancelled, including other designation assignments.' :
      !choices.preserve ? 'Only explicit cancellation can change this family. Preserving the schedule would leave it unchanged.' :
      'Preserved successors apply from their own start dates, including any starting on the reset date.',
  ].filter(Boolean).join(' ') : 'Discontinuation shortens only the latest version. The end date is exclusive.'
  function update(fields) {
    setForm(previous => ({ ...previous, ...fields }))
    setError('')
  }
  function unlock() {
    lock.current = false
    setBusy(false)
  }
  function review() {
    if (lock.current || refreshing) return
    Keyboard.dismiss()
    const session = snapshot().session
    let plan
    try {
      plan = lifecyclePlan(row, family, today, action, form)
    } catch (err) {
      return setError(err.message)
    }
    const stopBeforeStart = !reset && plan.date === row.effective_from
    const title = reset ? (cancel ? 'Reset family and cancel all scheduled versions?' : 'Reset this family?') :
      (stopBeforeStart ? 'Cancel this scheduled version?' : 'Discontinue this version?')
    lock.current = true
    setBusy(true)
    setError('')
    Alert.alert(title, [effect, 'Effective ' + plan.date, 'Family · ' + row.policy_key, scope,
      plan.body.reason, 'Employee balances and financial transactions stay unchanged.'].filter(Boolean).join('\n\n'), [
      { text: 'Go back', style: 'cancel', onPress: unlock },
      { text: cancel ? 'Reset and cancel all' : stopBeforeStart ? 'Cancel version' : 'Confirm', style: 'destructive',
        onPress: async () => {
          if (lock.current !== true || snapshot().session !== session) return
          lock.current = 'saving'
          try {
            const result = await changeBonus(row, family, today, action, form)
            if (snapshot().session !== session) return
            clear()
            refreshResource('bonus-results')
            complete({ ...result, action, ids: [...new Set(plan.rows.flatMap(item => item.designation_ids))] })
            refreshResource('bonus')
          } catch (err) {
            if (snapshot().session !== session) return
            if (err.status === 409) {
              setError('Family conflict. A discontinued version cannot be shortened again. Check the refreshed dates and scheduled versions. ' + (err.reason || ''))
              refreshResource('bonus')
            } else if ([400, 403, 404].includes(err.status)) setError(err.message)
            else setError('Could not confirm this change. Refresh the family before retrying.')
          } finally {
            unlock()
          }
        } },
    ], { cancelable: false })
  }
  if (!action) return <>
    <Text>Discontinue the latest version individually or reset the family across its designations. Neither action changes salaries, employee bonuses or transactions.</Text>
    {latest && <Choice label="Discontinue Policy" disabled={refreshing} onPress={() => setAction('discontinue')} />}
    {row.discontinued_at && row.effective_to > earliest && <Text>This discontinued version cannot be shortened again.</Text>}
    {(choices.preserve || choices.cancel) &&
      <Choice label="Reset policy family" disabled={refreshing} onPress={() => setAction('reset')} />}
  </>
  return <View className="gap-3 rounded-xl border border-amber-300 bg-white p-4">
    <Text className="font-semibold">{reset ? 'Family reset' : 'Discontinue Policy'}</Text>
    <Text>{effect}</Text>
    <Text selectable>{scope}</Text>
    {reset ? <>
      {scheduled && <Text>A scheduled selection requires explicit cancellation of all scheduled versions and ends any current version tomorrow.</Text>}
      <Choice label="Preserve scheduled versions" disabled={busy || !choices.preserve} selected={!cancel && choices.preserve} onPress={() => update({ scheduled: 'preserve' })} />
      <Choice label="Cancel all scheduled versions" disabled={busy || !choices.cancel} selected={cancel} onPress={() => update({ scheduled: 'cancel' })} />
      <TextInput accessibilityLabel="Reset reason" className={input} editable={!busy} multiline placeholder="Optional reason (500 characters)"
        value={form.reason} onChangeText={reason => update({ reason })} />
    </> : <>
      <Text>Leave blank to end on {earliest}.{scheduled ? ' Ending on the start date cancels this version before it applies.' : ''}</Text>
      <TextInput accessibilityLabel="Exclusive end" className={input} editable={!busy} placeholder="YYYY-MM-DD"
        value={form.effectiveTo} onChangeText={effectiveTo => update({ effectiveTo })} />
    </>}
    {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
    <Choice label={busy ? 'Checking…' : 'Review change'} disabled={busy || refreshing || (reset ? !choices[form.scheduled] : !latest)} selected onPress={review} />
    <Choice label="Keep policy" disabled={busy} onPress={() => close()} />
  </View>
}
