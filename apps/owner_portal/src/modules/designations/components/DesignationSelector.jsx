import { useOnReturn } from '../../../drafts/useFormDraft'
import { useEffect } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import SearchDropdown, { DropdownOptions } from '../../../components/SearchDropdown'
import LoadFeedback from '../../../components/LoadFeedback'
import { validId } from '../../branches/services/branchService'
import { branchAvailable, eligibleDesignation } from '../designationEligibility'
import { getDesignation } from '../services/designationService'
import { useDesignationBranch, useDesignationResource } from '../useDesignations'
import { useDesignationSelector } from '../useDesignationSelector'

function Options({ excludeId, branch, context, search, selected, onSelect }) {
  const state = useDesignationSelector(branch, context, search)
  const rows = state.rows.filter(row => row.id !== excludeId)
  return <DropdownOptions rows={rows} selectedId={selected?.id} choose={onSelect}
    subtitle={item => item.branch_id ? branch.branch_name : 'Organization-wide'}
    empty={!state.loading && !state.more && !state.errors.length ? 'No eligible designations found.' : null}
    footer={<>
      {state.errors.map(error => <LoadFeedback key={error.error} state={error} label="Loading designations" />)}
      {state.loading ? <ActivityIndicator accessibilityLabel="Loading designations" color="#0f766e" /> :
        state.more && <Pressable accessibilityRole="button" onPress={state.next} className="p-3">
          <Text className="text-center font-semibold text-teal-700">Load more designations</Text>
        </Pressable>}
    </>} />
}

function Picker({ excludeId, branchId, context, selected, onSelect, onValidatedIdChange, disabled }) {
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
    <View className="gap-2">
      <SearchDropdown label="Designation" placeholder="Select designation" searchLabel="Search designations"
        disabled={disabled || !ready} value={valid ? selection.data.name : checking ? selected?.name : undefined}
        onSelect={item => {
          if (item.id === selected?.id) selection.reload()
          else onSelect(item)
        }}>
        {(search, choose) => <Options key={search} excludeId={excludeId} branch={branch.data}
          context={context} search={search} selected={selected} onSelect={choose} />}
      </SearchDropdown>
      {selected && ready && !checking && !valid && !selection.error &&
        <Text accessibilityRole="alert" className="text-red-700">This designation is unavailable. Choose another designation.</Text>}
      {notice && <Text className="text-amber-800">{notice}</Text>}
      {enabled && <LoadFeedback state={{ ...branch, warning: null, invalid: disabled }} label="Checking branch" />}
      {selectionId && <LoadFeedback state={{ ...selection, invalid: disabled || selection.invalid }} label="Checking selection" />}
    </View>
  )
}

export default function DesignationSelector({ context = 'employee', ...props }) {
  return <Picker key={JSON.stringify([props.branchId, context])} context={context} {...props} />
}
