import { useState } from 'react'
import { Keyboard, Modal, Platform, Pressable, Text, View } from 'react-native'
import NativePicker from '@react-native-community/datetimepicker'
import { CalendarDays, X } from 'lucide-react-native'
import { calendarDay, clampDay, dateOnly } from './dateOnly'

export default function DatePicker({ label, value, onChange, disabled = false, required = false, minimum, maximum, placeholder = 'Select date' }) {
  const [draft, setDraft] = useState(null)
  const selected = calendarDay(value)
  const minimumDate = calendarDay(minimum)
  const maximumDate = calendarDay(maximum)
  const unavailable = disabled || !!(minimumDate && maximumDate && minimumDate > maximumDate)
  const bounds = { minimumDate, maximumDate }
  const display = selected?.toLocaleDateString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric',
  }) || value || placeholder

  function open() {
    Keyboard.dismiss()
    setDraft(clampDay(selected || new Date(), minimumDate, maximumDate))
  }

  function close() {
    setDraft(null)
  }

  function confirm(date) {
    close()
    if (unavailable || !date) return
    const day = dateOnly(date)
    if (!calendarDay(day) || (minimumDate && day < minimum) || (maximumDate && day > maximum)) return
    onChange(day)
  }

  return (
    <View className="flex-row items-center rounded-xl border border-slate-300 bg-white">
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{ text: display }}
        disabled={unavailable} onPress={open} className="flex-1 flex-row items-center justify-between px-3 py-3">
        <Text style={{ flexShrink: 1 }} className={selected ? 'text-base text-slate-900' : 'text-base text-slate-500'}>{display}</Text>
        <CalendarDays size={20} color="#0f766e" />
      </Pressable>
      {!required && !!value && (
        <Pressable accessibilityRole="button" accessibilityLabel={'Clear ' + label} disabled={disabled}
          onPress={() => onChange('')} className="p-3">
          <X size={20} color="#64748b" />
        </Pressable>
      )}
      {draft && (Platform.OS === 'android' ? (
        <NativePicker {...bounds} mode="date" display="calendar" value={draft} onDismiss={close}
          onValueChange={(_, date) => confirm(date)} />
      ) : (
        <Modal transparent animationType="fade" onRequestClose={close}>
          <View className="flex-1 items-center justify-center bg-slate-900/40">
            <View className="w-full max-w-sm rounded-2xl bg-white p-3">
              <Text className="p-2 text-lg font-semibold text-slate-800">{label}</Text>
              <NativePicker {...bounds} mode="date" display="inline" themeVariant="light" accentColor="#0f766e"
                value={draft} onValueChange={(_, date) => setDraft(date)} />
              <View className="flex-row justify-end gap-3">
                <Pressable accessibilityRole="button" onPress={close} className="p-3">
                  <Text className="text-base text-slate-600">Cancel</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => confirm(draft)} className="rounded-xl bg-teal-700 p-3">
                  <Text className="text-base font-semibold text-white">Done</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      ))}
    </View>
  )
}
