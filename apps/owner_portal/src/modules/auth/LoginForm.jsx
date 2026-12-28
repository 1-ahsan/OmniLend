import { useState } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Brand } from '../../components/Screen'
import { authenticate } from './authService'
import { logout } from './session'

const field = 'rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900'

export default function LoginForm({ replace, notice }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    if (busy) return
    if ((!replace && !email.trim()) || !password) return setError('Complete all fields to continue.')
    setBusy(true)
    setError('')
    try {
      await authenticate(email, password)
    } catch (err) {
      const unauthorized = replace ? 'Your session expired. Sign in again.' : 'Invalid email or password.'
      setError(err.status === 401 ? unauthorized : err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
          <View className="mx-auto w-full max-w-md gap-5 p-6">
            <Brand />
            <View className="gap-2">
              <Text className="text-sm font-semibold uppercase tracking-widest text-teal-700">Owner portal</Text>
              <Text accessibilityRole="header" className="text-3xl font-bold text-slate-900">
                {replace ? 'Set a new password' : 'Sign in'}
              </Text>
              {replace && <Text className="text-slate-600">Use at least 12 characters with letters and a number or symbol, up to 72 bytes.</Text>}
            </View>
            {!replace && <View className="gap-2">
              <Text className="font-medium text-slate-700">Email address</Text>
              <TextInput accessibilityLabel="Email address" autoCapitalize="none" autoCorrect={false}
                keyboardType="email-address" autoComplete="email" value={email} onChangeText={setEmail}
                editable={!busy} className={field} />
            </View>}
            <View className="gap-2">
              <Text className="font-medium text-slate-700">{replace ? 'New password' : 'Password'}</Text>
              <TextInput accessibilityLabel={replace ? 'New password' : 'Password'} secureTextEntry
                autoComplete={replace ? 'new-password' : 'current-password'} value={password}
                editable={!busy} onChangeText={setPassword} onSubmitEditing={submit} className={field} />
            </View>
            {!!(error || notice) && <Text accessibilityRole="alert" className="text-red-700">{error || notice}</Text>}
            <Pressable accessibilityRole="button" disabled={busy} onPress={submit}
              className="items-center rounded-xl bg-teal-700 p-4 active:bg-teal-800">
              {busy ? <ActivityIndicator color="white" /> :
                <Text className="text-base font-semibold text-white">{replace ? 'Save password' : 'Sign in'}</Text>}
            </Pressable>
            {replace && <Pressable accessibilityRole="button" disabled={busy} onPress={() => logout()} className="p-3">
              <Text className="text-center font-semibold text-teal-700">Back to sign in</Text>
            </Pressable>}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}
