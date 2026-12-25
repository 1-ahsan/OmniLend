import { DraftBar, useFormDraft, useOnReturn } from '../../../drafts/useFormDraft'
import { salaryRange } from '../../organizationPolicies/salaryPolicy'
import { useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { UserCheck } from 'lucide-react-native'
import LoadFeedback from '../../../components/LoadFeedback'
import DesignationSelector from '../../designations/components/DesignationSelector'
import { branchAvailable } from '../../designations/designationEligibility'
import { getSalaryPolicy } from '../../designations/services/designationService'
import { useDesignationResource } from '../../designations/useDesignations'
import BranchDropdown from './BranchDropdown'

function Field({ label, value, change, keyboard, disabled }) {
  return (
    <View className="gap-1">
      <Text className="font-medium text-slate-800">{label}</Text>
      <TextInput accessibilityLabel={label} editable={!disabled} value={value} onChangeText={change}
        autoCapitalize="none" keyboardType={keyboard} autoCorrect={false}
        className="rounded-xl border border-slate-300 p-3 text-base text-slate-900" />
    </View>
  )
}

export default function RehireForm({ person, branches, disabled, review }) {
  const editor = useFormDraft(['rehire', person.id], {
    context: person.role === 'operator' ? 'operator' : 'employee', branchId: null, selected: null, salary: String(person.salary ?? ''), email: person.email ?? '', reason: '',
  })
  const [context, setContext] = editor.field('context')
  const [branchId, setBranch] = editor.field('branchId')
  const [selected, setSelected] = editor.field('selected')
  const [verifiedId, setVerified] = useState(null)
  const [salary, setSalary] = editor.field('salary')
  const [email, setEmail] = editor.field('email')
  const [reason, setReason] = editor.field('reason')
  const policy = useDesignationResource(verifiedId, getSalaryPolicy, 'the salary policy')
  useOnReturn(() => { if (verifiedId) policy.reload() })
  const choices = branches.filter(branchAvailable).map(row => ({ ...row, name: row.branch_name }))
  const branch = choices.find(row => row.id === branchId)
  const operator = context === 'operator'
  const ready = branch && verifiedId && policy.data && !policy.refreshing

  function resetSelection() {
    setSelected(null)
    setVerified(null)
  }

  return (
    <View className="gap-3">
      <DraftBar draft={editor} disabled={disabled} onDiscard={() => setVerified(null)} />
      <Text>Start a new employment period and keep the previous history.</Text>
      <View className="flex-row gap-2">
        {['employee', 'operator'].map(type => (
          <Pressable key={type} accessibilityRole="radio" accessibilityState={{ checked: type === context }}
            disabled={disabled || type === context} onPress={() => { resetSelection(); setContext(type) }}
            className={type === context ? 'flex-1 rounded-xl bg-teal-700 p-3' : 'flex-1 rounded-xl bg-slate-100 p-3'}>
            <Text className={type === context ? 'text-center text-white' : 'text-center text-slate-800'}>
              {type === 'operator' ? 'Data operator' : 'Ordinary employee'}
            </Text>
          </Pressable>
        ))}
      </View>
      <BranchDropdown choices={choices} selected={branchId} label="Rehire branch · Required" disabled={disabled}
        onSelect={id => { if (id !== branchId) { setVerified(null); setBranch(id) } }} />
      {branchId && !branch && <Text role="alert">Select an active branch to continue.</Text>}
      <DesignationSelector branchId={branch?.id} context={context} selected={selected} disabled={disabled}
        onSelect={item => { if (item.id !== selected?.id) { setVerified(null); setSelected(item) } }} onValidatedIdChange={setVerified} />
      {verifiedId && <>
        <LoadFeedback state={{ ...policy, invalid: disabled }} label="Loading salary policy" />
        {policy.data && <Text>Permitted salary · {salaryRange(policy.data)}</Text>}
        {policy.data !== undefined && <Pressable disabled={disabled || policy.refreshing} onPress={policy.reload}>
          <Text className="py-2 font-semibold text-teal-700">Refresh salary policy</Text>
        </Pressable>}
      </>}
      {operator && (person.role === 'operator' && person.email ? <Text>Login email · {person.email}</Text> :
        <Field label="Login email" value={email} change={setEmail} keyboard="email-address" disabled={disabled} />)}
      <Field label="Rehire salary" value={salary} change={setSalary} keyboard="decimal-pad" disabled={disabled} />
      <Field label={Number(salary) === Number(person.salary) ? 'Rehire reason · Optional' : 'Rehire reason · Required'}
        value={reason} change={setReason} disabled={disabled} />
      <Pressable accessibilityRole="button" disabled={disabled || !ready}
        onPress={() => review('rehire', { branchId, context, selected, verifiedId, salary, email, reason }, policy.data, editor.clear)}
        className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-700 p-3 disabled:opacity-50">
        <UserCheck size={18} color="white" /><Text className="font-semibold text-white">Review rehire</Text>
      </Pressable>
    </View>
  )
}
