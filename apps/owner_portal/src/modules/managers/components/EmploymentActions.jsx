import { DraftBar, useFormDraft } from '../../../drafts/useFormDraft'
import { useState } from 'react'
import { Alert, Pressable, Text, TextInput, View } from 'react-native'
import { UserCheck, UserMinus, UserX } from 'lucide-react-native'

const messages = {
  deactivate: 'Access will be disabled and existing sessions invalidated. The branch assignment stays unchanged. Pending transfers are not cancelled and may fail when processed.',
  reactivate: 'The server will check the designation, effective salary range, branch and capacity. Existing credentials are retained. A missing account may receive a temporary password. Locked accounts cannot be unlocked here.',
  terminate: 'Access will be disabled, sessions invalidated and any pending transfer cancelled automatically. The branch assignment remains recorded. Ordinary reactivation is unavailable after termination. Returning requires a separate rehire process.',
}

export default function EmploymentActions({ manager, employee, disabled, onAction }) {
  const person = employee ?? manager
  const [terminating, setTerminating] = useState(false)
  const editor = useFormDraft(['employment', employee ? 'employee' : 'manager', person.id, person.employment], {
    reason: '', note: '',
  })
  const [reason, setReason] = editor.field('reason')
  const [note, setNote] = editor.field('note')
  const active = person.employment === 'active'
  if (!active && person.employment !== 'inactive') {
    return <Text>Employment ended. Returning requires a separate rehire process.</Text>
  }
  const action = active ? 'deactivate' : 'reactivate'
  const label = active ? 'Deactivate Employment' : 'Reactivate Employment'
  const Icon = active ? UserMinus : UserCheck

  function confirm(operation, title) {
    const ending = operation === 'terminate'
    if (employee) return onAction(operation, ending ? reason : note, editor.clear)
    if (ending && !reason.trim()) return Alert.alert('Enter a termination reason.')
    const detail = ending ? '\n\nReason · ' + reason.trim() : ''
    Alert.alert(title + '?', manager.name + '\n\n' + messages[operation] + detail, [
      { text: 'Cancel', style: 'cancel' },
      { text: title, style: ending ? 'destructive' : 'default', onPress: async () => { if (await onAction(operation, reason)) editor.clear() } },
    ])
  }

  return (
    <View className="gap-3">
      <DraftBar draft={editor} disabled={disabled} onDiscard={() => setTerminating(false)} />
      {employee && <TextInput multiline maxLength={1000} editable={!disabled} value={note} onChangeText={setNote}
        accessibilityLabel="Employment reason" placeholder={active ? 'Deactivation reason (optional)' : 'Reactivation reason (optional)'}
        className="rounded-xl border border-slate-300 p-3 text-base text-slate-900" />}
      {!active && manager?.accountStatus === 'locked' ?
        <Text className="text-amber-800">Reactivation is blocked while the account is locked.</Text> :
        <Pressable accessibilityRole="button" disabled={disabled} onPress={() => confirm(action, label)}
          className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-50 p-3 disabled:opacity-50">
          <Icon color="#0f766e" size={18} />
          <Text className="font-semibold text-teal-800">{label}</Text>
        </Pressable>}
      {terminating && <>
        <Text className="font-medium text-slate-800">Termination reason · Required</Text>
        <TextInput multiline maxLength={1000} editable={!disabled} value={reason} onChangeText={setReason}
          accessibilityLabel="Termination reason" placeholder="Up to 1,000 characters"
          className="rounded-xl border border-slate-300 p-3 text-base text-slate-900" />
      </>}
      <Pressable accessibilityRole="button" disabled={disabled}
        onPress={() => terminating ? confirm('terminate', 'Terminate Employment') : setTerminating(true)}
        className="flex-row items-center justify-center gap-2 rounded-xl bg-red-700 p-3 disabled:opacity-50">
        <UserX color="white" size={18} />
        <Text className="font-semibold text-white">{terminating ? 'Review Termination' : 'Terminate Employment'}</Text>
      </Pressable>
      {terminating && <Pressable accessibilityRole="button" disabled={disabled} onPress={() => setTerminating(false)}>
        <Text className="text-center text-slate-600">Cancel termination</Text>
      </Pressable>}
    </View>
  )
}
