import { useOnReturn } from '../../../drafts/useFormDraft'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native'
import { Check, Search } from 'lucide-react-native'
import LoadFeedback from '../../../components/LoadFeedback'
import { validId } from '../../branches/services/branchService'
import { branchAvailable, eligibleDesignation } from '../designationEligibility'
import { getDesignation } from '../services/designationService'
import { useDesignationBranch, useDesignationResource } from '../useDesignations'
import { useDesignationSelector } from '../useDesignationSelector'
import { DesignationSummary } from './DesignationCard'

function Options({ excludeId, branch, context, search, selected, onSelect }) {
  const state = useDesignationSelector(branch, context, search)
  const rows = state.rows.filter(row => row.id !== excludeId)
  return (
    <View className="gap-2">
      {rows.map(item => (
        <Pressable accessibilityRole="radio" accessibilityState={{ checked: item.id === selected?.id }}
          key={item.id} onPress={() => onSelect(item)}
          className="flex-row items-center gap-2 rounded-xl border border-slate-200 p-3">
          <View className="flex-1"><DesignationSummary item={item} branchName={branch.branch_name} /></View>
          {item.id === selected?.id && <Check color="#0f766e" size={20} />}
        </Pressable>
      ))}
      {state.errors.map(error => <LoadFeedback key={error.error} state={error} label="Loading designations" />)}
      {state.loading ? <ActivityIndicator accessibilityLabel="Loading designations" color="#0f766e" /> :
        state.more ? <Pressable accessibilityRole="button" onPress={state.next} className="p-3">
          <Text className="text-center font-semibold text-teal-700">Load more designations</Text>
        </Pressable> : !rows.length && !state.errors.length && <Text>No eligible designations found.</Text>}
    </View>
  )
}

function Picker({ excludeId, branchId, context, selected, onSelect, onValidatedIdChange, disabled }) {
  const [search, setSearch] = useState('')
  const supported = context === 'employee' || context === 'operator'
  const enabled = supported && validId(branchId)
  const branch = useDesignationBranch(enabled ? branchId : null)
  const ready = enabled && !branch.refreshing && branchAvailable(branch.data)
  const selectionId = ready && validId(selected?.id) ? selected.id : null
  const selection = useDesignationResource(selectionId, getDesignation, 'this designation', selectionId)
  useOnReturn(() => {
    if (enabled) branch.reload()
    if (selectionId) selection.reload()
  })
  const checking = enabled && (branch.loading || branch.refreshing || (selectionId && (selection.loading || selection.refreshing)))
  const valid = selectionId !== excludeId && ready && !checking && eligibleDesignation(selection.data, branch.data, context)
  const verifiedId = valid ? selection.data.id : null

  useEffect(() => {
    onValidatedIdChange?.(verifiedId)
  }, [verifiedId, onValidatedIdChange])

  let notice
  if (!supported) notice = context === 'manager' ? 'Manager designations are resolved automatically.' : 'Unsupported employee type.'
  else if (!enabled) notice = 'Select an active branch before choosing a designation.'
  else if (!ready && !branch.loading && !branch.error) notice = branch.warning || 'Branch unavailable.'

  return (
    <View className="gap-3">
      <Text className="font-semibold text-slate-800">Designation</Text>
      {selected && <>
        <Text>Selected · {selection.data?.name ?? selected.name ?? 'Unknown designation'}</Text>
        {!checking && !valid && <Text accessibilityRole="alert" className="text-red-700">
          This selection is unavailable or could not be verified. Choose an eligible designation before submitting.
        </Text>}
      </>}
      {notice && <Text className="text-amber-800">{notice}</Text>}
      {enabled && <LoadFeedback state={{ ...branch, warning: null, invalid: disabled }} label="Checking branch" />}
      {selectionId && <LoadFeedback state={{ ...selection, invalid: disabled || selection.invalid }} label="Checking selection" />}
      {ready && !disabled && <>
        <View className="flex-row items-center gap-2 rounded-xl border border-slate-300 px-3">
          <Search color="#64748b" size={18} />
          <TextInput accessibilityLabel="Search designations" autoCorrect={false} maxLength={100}
            placeholder="Search designations" value={search} onChangeText={setSearch} className="flex-1 py-3 text-base text-slate-900" />
        </View>
        <Options excludeId={excludeId} key={search.trim()} branch={branch.data} context={context} search={search.trim()}
          selected={selected} onSelect={onSelect} />
      </>}
    </View>
  )
}

export default function DesignationSelector({ context = 'employee', ...props }) {
  return <Picker key={JSON.stringify([props.branchId, context])} context={context} {...props} />
}
