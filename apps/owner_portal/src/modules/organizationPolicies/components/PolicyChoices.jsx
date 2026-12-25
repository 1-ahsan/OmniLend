import { useState } from 'react'
import { Pressable, Text, TextInput } from 'react-native'

export function Choice({ label, selected, onPress, disabled }) {
  return (
    <Pressable style={{ opacity: disabled ? 0.5 : 1, minHeight: 46, justifyContent: 'center' }} accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
      className={selected ? 'rounded-xl bg-teal-700 p-3' : 'rounded-xl bg-slate-200 p-3'}>
      <Text style={{ textAlign: 'center' }} className={selected ? 'font-semibold text-white' : 'font-semibold text-slate-800'}>{label}</Text>
    </Pressable>
  )
}

export function designationLabel(item, catalog) {
  const location = item.branch_id ? 'Branch · ' + (catalog.branches.get(item.branch_id) ?? 'Unavailable') : 'Organization-wide'
  return [item.name, item.is_system ? 'System' : 'Custom', location].join(' · ')
}

export function Picker({ catalog, choose, activeOnly, disabled, pageSize = 12 }) {
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(pageSize)
  const results = [...catalog.names.values()].filter(item => (!activeOnly || item.is_active === true) &&
    designationLabel(item, catalog).toLowerCase().includes(search.trim().toLowerCase()))
  return <>
    <TextInput accessibilityLabel="Filter designations" editable={!disabled} value={search}
      onChangeText={value => { setSearch(value); setLimit(pageSize) }}
      placeholder="Search designation or branch" className="rounded-xl border border-slate-300 bg-white p-3" />
    {results.slice(0, limit).map(item => <Choice key={item.id} disabled={disabled}
      label={designationLabel(item, catalog) + (item.is_active === false ? ' · Inactive' : '')} onPress={() => choose(item.id)} />)}
    {results.length > limit && <Choice label="More designations" disabled={disabled} onPress={() => setLimit(limit + pageSize)} />}
    {!results.length && <Text>No matching designations.</Text>}
  </>
}
