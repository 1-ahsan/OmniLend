import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { AppState, Modal, Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Eye, EyeOff } from 'lucide-react-native'

export default function TemporaryCredentials({ ref, onDismiss, recipient = 'manager' }) {
  const credential = useRef(null)
  const [visible, setVisible] = useState(false)
  const [revealed, setRevealed] = useState(false)

  function dismiss() {
    if (!credential.current) return
    credential.current = null
    setRevealed(false)
    setVisible(false)
    onDismiss()
  }

  useImperativeHandle(ref, () => ({
    show(value) {
      if (credential.current) return
      credential.current = value
      setVisible(true)
    },
  }))

  useEffect(() => () => { credential.current = null }, [])
  useEffect(() => {
    if (!visible) return
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') setRevealed(false)
    })
    const expiry = Date.parse(credential.current.temporaryPasswordExpiresAt)
    const timer = setTimeout(dismiss, Math.min(expiry - Date.now(), 2147483647))
    return () => {
      subscription.remove()
      clearTimeout(timer)
    }
  }, [visible])

  if (!visible || !credential.current) return null
  const { temporaryPassword, temporaryPasswordExpiresAt, mustChangePassword } = credential.current
  const Icon = revealed ? EyeOff : Eye
  return (
    <Modal visible onRequestClose={dismiss} animationType="none">
      <SafeAreaView style={{ flex: 1, backgroundColor: '#f8fafc' }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }}>
          <View className="gap-5 rounded-2xl border border-slate-200 bg-white p-5">
            <Text accessibilityRole="header" className="text-xl font-bold text-slate-900">Temporary password issued</Text>
            <Text className="text-base text-slate-700">Share privately with the {recipient} now. This password cannot be viewed again after closing.</Text>
            <Text className="rounded-lg bg-slate-100 p-3 font-mono text-lg text-slate-900">
              {revealed ? temporaryPassword : '••••••••'}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => setRevealed(value => !value)}
              className="flex-row items-center gap-2 py-2">
              <Icon size={18} color="#0f766e" />
              <Text className="font-semibold text-teal-700">{revealed ? 'Hide password' : 'Show password'}</Text>
            </Pressable>
            <Text>Expires · {new Date(temporaryPasswordExpiresAt).toLocaleString()}</Text>
            {mustChangePassword && <Text>The {recipient} must replace this password at first sign-in before normal access.</Text>}
            <Pressable accessibilityRole="button" onPress={dismiss} className="rounded-xl bg-teal-700 p-4">
              <Text className="text-center font-semibold text-white">Close and clear password</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  )
}
