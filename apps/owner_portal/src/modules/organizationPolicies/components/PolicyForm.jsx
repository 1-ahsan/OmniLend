import { createContext, useContext, useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Choice } from './PolicyChoices'

const Validation = createContext(null)

export function FieldError({ name }) {
  const { error, content, scroll } = useContext(Validation) ?? {}
  const marker = useRef(null)
  if (error?.field !== name) return null
  return <View ref={marker} collapsable={false} onLayout={() => {
    marker.current?.measureLayout(content.current, (_, y) => {
      scroll.current?.scrollTo({ y: Math.max(0, y - 120) })
    })
  }}>
    <Text accessibilityRole="alert" className="text-red-700">{error.message}</Text>
  </View>
}

export default function PolicyForm({ children, busy, disabled, error, submit, cancel = () => router.back(), label = 'Save Policy' }) {
  const [header, setHeader] = useState(0)
  const frame = useRef(null)
  const scroll = useRef(null)
  const content = useRef(null)
  return <SafeAreaView ref={frame} onLayout={() => frame.current?.measureInWindow((_, y) => setHeader(y))} edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={header}>
      <ScrollView ref={scroll} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View ref={content} collapsable={false} className="gap-3 p-5">
          <Text className="text-sm text-slate-600">All fields are required unless marked optional.</Text>
          <Validation.Provider value={{ error, scroll, content }}>{children}</Validation.Provider>
        </View>
      </ScrollView>
      <View className="gap-2 border-t border-slate-200 bg-white px-4 py-3">
        {!!error && !error.field && <ScrollView style={{ maxHeight: 88 }} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="alert" className="text-red-700">{error.message ?? error}</Text>
        </ScrollView>}
        <View className="flex-row items-center gap-3">
          <Choice label="Cancel" disabled={busy} onPress={cancel} />
          <View className="flex-1">
            <Choice selected label={busy ? 'Saving…' : label} disabled={busy || !!disabled} onPress={submit} />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>
}
