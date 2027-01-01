import { useCallback, useRef, useState } from 'react'
import { ScrollView, Text, TextInput, View } from 'react-native'
import { useFocusEffect, usePreventRemove } from 'expo-router'
import { changePassword, passwordIssue } from '../src/modules/auth/authService'
import { snapshot } from '../src/modules/auth/session'
import { Choice } from '../src/modules/organizationPolicies/components/PolicyChoices'

export default function AccountSettings() {
  const [fields, setFields] = useState({})
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  usePreventRemove(busy, ({ repeat }) => { if (!snapshot().session) repeat() })
  useFocusEffect(useCallback(() => () => { setFields({}); setNotice('') }, []))
  async function submit() {
    if (lock.current) return
    const { current, next, confirm } = fields
    const issue = passwordIssue(current, next, confirm)
    if (issue) return setNotice(issue)
    lock.current = true
    setBusy(true)
    setNotice('')
    setFields({})
    try {
      if (await changePassword(current, next, confirm)) setNotice('Your password has been changed.')
    } catch (error) {
      setNotice(error.message)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return <ScrollView className="bg-slate-50" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
    <View className="gap-4 p-5">
      <Text accessibilityRole="header" className="text-xl font-semibold text-slate-900">Change password</Text>
      <Text>Use at least 12 characters with letters and a digit, punctuation or symbol. Maximum 72 bytes.</Text>
      {[['current', 'Current password'], ['next', 'New password'], ['confirm', 'Confirm new password']].map(([key, label]) =>
        <View className="gap-2" key={key}>
          <Text className="font-semibold">{label}</Text>
          <TextInput accessibilityLabel={label} value={fields[key] ?? ''} editable={!busy} secureTextEntry
            autoComplete={key === 'current' ? 'current-password' : 'new-password'} autoCorrect={false} autoCapitalize="none"
            className="rounded-xl border border-slate-300 bg-white p-3 text-base"
            onChangeText={text => { setNotice(''); setFields(old => ({ ...old, [key]: text })) }} />
        </View>)}
      {!!notice && <Text accessibilityRole="alert" className="rounded-xl bg-white p-3 text-slate-900">{notice}</Text>}
      <Choice selected disabled={busy} label={busy ? 'Changing password…' : 'Change password'} onPress={submit} />
    </View>
  </ScrollView>
}
