import { useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { Check, Search } from 'lucide-react-native'

export default function BranchSelector({ choices, selected, onSelect, label = 'Destination branch', disabled = false }) {
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const matches = choices.filter(branch => [branch.name, branch.code].some(value => value?.toLowerCase().includes(term)))
  return (
    <View className="gap-2">
      <Text className="font-semibold text-slate-800">{label}</Text>
      <View className="flex-row items-center gap-2 rounded-xl border border-slate-300 px-3">
        <Search size={18} color="#64748b" />
        <TextInput editable={!disabled} className="flex-1 py-3 text-base text-slate-900" placeholder="Search by name or code"
          accessibilityLabel="Search branches" value={query} onChangeText={value => { setQuery(value); onSelect(null) }} />
      </View>
      {!matches.length && <Text>No matching active branches.</Text>}
      {matches.map(branch => (
        <Pressable disabled={disabled} key={branch.id} accessibilityRole="radio" accessibilityState={{ checked: branch.id === selected }}
          onPress={() => onSelect(branch.id)} className="flex-row items-center rounded-xl bg-slate-50 p-3">
          <View className="flex-1">
            <Text className="font-medium text-slate-900">{branch.name}</Text>
            <Text className="text-slate-600">{branch.code} · {branch.status}</Text>
          </View>
          {branch.id === selected && <Check size={20} color="#0f766e" />}
        </Pressable>
      ))}
    </View>
  )
}
