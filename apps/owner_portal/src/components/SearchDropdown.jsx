import { useState } from 'react'
import { FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Check, ChevronDown, Search, X } from 'lucide-react-native'

export function DropdownOptions({ rows, selectedId, choose, subtitle, empty, footer }) {
  return <FlatList data={rows} extraData={selectedId} keyExtractor={item => item.id}
    keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
    ListEmptyComponent={empty ? <Text className="py-4 text-slate-600">{empty}</Text> : null}
    ListFooterComponent={footer}
    renderItem={({ item }) => {
      const checked = item.id === selectedId
      const detail = subtitle(item)
      return <Pressable accessibilityRole="radio" accessibilityState={{ checked }}
        onPress={() => choose(item)} className="flex-row items-center gap-3 border-b border-slate-100 py-3 active:bg-teal-50">
        <View className="flex-1">
          <Text className={checked ? 'text-base font-semibold text-teal-700' : 'text-base text-slate-900'}>{item.name}</Text>
          {!!detail && <Text className="text-sm text-slate-500">{detail}</Text>}
        </View>
        {checked && <Check size={20} color="#0f766e" />}
      </Pressable>
    }} />
}

// Keep the options mounted only while open. Validation belongs to the parent field.
export default function SearchDropdown({ label, placeholder, searchLabel, value, disabled, onSelect, children }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  function close() {
    setOpen(false)
    setQuery('')
  }
  function choose(item) {
    close()
    onSelect(item)
  }

  return <View className="gap-2">
    <Text className="font-semibold text-slate-800">{label}</Text>
    <Pressable accessibilityRole="combobox" accessibilityLabel={label} accessibilityValue={{ text: value || placeholder }}
      accessibilityState={{ expanded: open, disabled: !!disabled }} disabled={disabled}
      onPress={() => { Keyboard.dismiss(); setOpen(true) }}
      className="flex-row items-center gap-2 rounded-xl border border-slate-300 bg-white p-3 disabled:opacity-60">
      <Text numberOfLines={1} className={value ? 'flex-1 text-base text-slate-900' : 'flex-1 text-base text-slate-500'}>
        {value || placeholder}
      </Text>
      <ChevronDown size={20} color="#0f766e" />
    </Pressable>
    {open && !disabled && <Modal transparent animationType="fade" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.4)' }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'center' }}>
          <Pressable accessible={false} onPress={close} className="absolute inset-0" />
          <View className="mx-4 gap-3 rounded-2xl bg-white p-4" style={{ maxHeight: '85%' }}>
            <View className="flex-row items-center justify-between">
              <Text accessibilityRole="header" className="text-lg font-semibold text-slate-900">{placeholder}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close options" onPress={close} hitSlop={8} className="p-2">
                <X size={20} color="#475569" />
              </Pressable>
            </View>
            <View className="flex-row items-center gap-2 rounded-xl border border-slate-300 px-3">
              <Search size={18} color="#64748b" />
              <TextInput accessibilityLabel={searchLabel} placeholder={searchLabel} value={query} onChangeText={setQuery}
                autoCorrect={false} autoCapitalize="none" maxLength={100} className="flex-1 py-3 text-base text-slate-900" />
            </View>
            {children(query.trim(), choose)}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>}
  </View>
}
