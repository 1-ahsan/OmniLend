import { DraftBar, useFormDraft, useOnReturn } from '../../../drafts/useFormDraft'
import { salaryRange } from '../../organizationPolicies/salaryPolicy'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Keyboard, Pressable, Text, TextInput, View } from 'react-native'
import { ArrowRightLeft } from 'lucide-react-native'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { branchAvailable, eligibleDesignation } from '../../designations/designationEligibility'
import DesignationSelector from '../../designations/components/DesignationSelector'
import { getSalaryPolicy } from '../../designations/services/designationService'
import { useDesignationResource } from '../../designations/useDesignations'
import BranchSelector from '../../managers/components/BranchSelector'
import TransferHistory from '../../managers/components/TransferHistory'
import { usePendingTransfer } from '../../managers/useManagers'
import { refreshEmployees } from '../useEmployees'
import { validateSalary } from '../employeeFields'
import { canSchedule, cancelTransfer, scheduleTransfer, transferBody } from '../services/employeeTransfer'

function salaryNotice(policy, salary) {
  if (policy === undefined) return ''
  if (!policy) return 'Unable to verify the destination salary range.'
  try {
    validateSalary(salary, policy)
    return ''
  } catch (error) {
    return error.message
  }
}

export default function EmployeeTransfers({ person, state, transfers, branch, designation, busy, lock, unlock }) {
  const [open, setOpen] = useState(false)
  const editor = useFormDraft(['employee-transfer', person.id, person.branchId], {
    branchId: null, selected: null, reason: '',
  })
  const [branchId, setBranch] = editor.field('branchId')
  const [selected, setSelected] = editor.field('selected')
  const [verified, setVerified] = useState(null)
  const [reason, setReason] = editor.field('reason')
  const [error, setError] = useState('')
  const request = useRef(null)
  const pending = person.transfers?.find(item => item.status === 'pending')
  usePendingTransfer(person.id, pending, state.refreshing || busy, refreshEmployees)
  useEffect(() => () => request.current?.abort(), [])

  const choices = state.branches.filter(row => branchAvailable(row) && row.id !== person.branchId)
    .map(row => ({ ...row, name: row.branch_name }))
  const destination = choices.find(row => row.id === branchId)
  const current = state.names?.get(person.designationId)
  const context = person.role === 'operator' ? 'operator' : 'employee'
  const preserve = eligibleDesignation(current, destination, context)
  const replace = destination && current?.branch_id && !preserve && context === 'employee'
  const designationId = preserve ? current.id : replace && selected?.id === verified ? verified : null
  const policy = useDesignationResource(designationId, getSalaryPolicy, 'the destination salary policy')
  useOnReturn(() => { if (designationId) policy.reload() })
  const notice = salaryNotice(policy.data, person.salary)
  const ready = destination && designationId && policy.data && !policy.refreshing && !notice
  const blocked = busy || state.refreshing || !!state.error
  const scheduled = transfers?.find(item => item.status === 'pending')
  const title = pending ? 'Cancel Transfer' : 'Schedule Transfer'

  function chooseBranch(id) {
    if (id === branchId) return
    setBranch(id)
    setSelected(null)
    setVerified(null)
    setError('')
  }

  function reset() {
    setOpen(false)
    setVerified(null)
    setError('')
  }

  function review() {
    if (blocked || (!pending && !ready)) return
    Keyboard.dismiss()
    const choice = { branchId, designationId, reason }
    if (!pending) {
      try {
        transferBody(person, choice)
      } catch (err) {
        setError(err.message)
        return
      }
    }
    if (!lock()) return
    setError('')
    const controller = new AbortController()
    request.current = controller
    const session = snapshot().session
    const message = scheduled ?
      'Cancel the pending move to ' + scheduled.destination.name + ' scheduled for ' + scheduled.effectiveLabel + '?' :
      [branch(person.branchId).name + ' → ' + destination.name, preserve ? current.name : selected.name,
        reason.trim(), 'Scheduled for the next tenant-local midnight. The current assignment stays in effect until processing succeeds.',
        context === 'operator' && 'Existing operator sessions will be invalidated on completion.'].filter(Boolean).join('\n\n')
    let submitted = false
    function release() {
      request.current = null
      unlock()
    }
    async function submit() {
      if (submitted || request.current !== controller || session !== snapshot().session || controller.signal.aborted) return
      submitted = true
      try {
        if (pending) await cancelTransfer(person, pending.id, controller.signal)
        else await scheduleTransfer(person, choice, controller.signal)
        if (controller.signal.aborted || session !== snapshot().session) return
        if (!pending) editor.clear()
        reset()
        Alert.alert(pending ? 'Transfer cancelled' : 'Transfer scheduled')
      } catch (err) {
        if (controller.signal.aborted || session !== snapshot().session) return
        setError(err.message)
        if (designationId) policy.reload()
      } finally {
        if (!controller.signal.aborted && session === snapshot().session) {
          release()
          refreshEmployees(person.id)
        }
      }
    }
    Alert.alert(title + '?', message, [
      { text: pending ? 'Keep transfer' : 'Cancel', style: 'cancel', onPress: release },
      { text: title, style: pending ? 'destructive' : 'default', onPress: submit },
    ], { cancelable: false })
  }

  return (
    <View className="gap-3">
      <Text>Current branch · {branch(person.branchId).name}</Text>
      <Text>Current designation · {designation(person.designationId)}</Text>
      {scheduled && <TransferHistory transfers={[scheduled]} designation={designation} />}
      {!person.transfers ? <Text>Transfer information unavailable. Pull down to retry.</Text> :
        !pending && !canSchedule(person) ? <Text>Transfers require active employment, a branch and a resolved designation.</Text> :
          !pending && !open ? (
            <Pressable accessibilityRole="button" disabled={blocked} onPress={() => setOpen(true)}
              className="flex-row items-center gap-2 py-2">
              <ArrowRightLeft size={18} color="#0f766e" /><Text className="font-semibold text-teal-700">{title}</Text>
            </Pressable>
          ) : <>
            {!pending && <>
              <DraftBar draft={editor} disabled={busy} onDiscard={reset} />
              <BranchSelector choices={choices} selected={branchId} onSelect={chooseBranch} disabled={busy} />
              {branchId && !destination && <Text>Destination unavailable. Select another active branch.</Text>}
              {destination && (preserve ? <Text>Destination designation · {current.name} (unchanged)</Text> :
                replace ? <>
                  <Text>Choose a designation applicable to the destination branch.</Text>
                  <DesignationSelector branchId={branchId} context={context} selected={selected} disabled={busy}
                    onSelect={item => { setSelected(item); setError('') }} onValidatedIdChange={setVerified} />
                </> : <Text>Current designation unavailable. Refresh employee details before scheduling.</Text>)}
              {designationId && <>
                <LoadFeedback state={{ ...policy, invalid: busy }} label="Checking salary policy" />
                {policy.data && <Text>Permitted salary · {salaryRange(policy.data)}</Text>}
                {!!notice && <Text className="text-amber-800">{notice}</Text>}
                {policy.data !== undefined && <Pressable disabled={busy || policy.refreshing} onPress={policy.reload}>
                  <Text className="py-2 font-semibold text-teal-700">Refresh salary policy</Text>
                </Pressable>}
              </>}
              <TextInput accessibilityLabel="Transfer reason" placeholder="Transfer reason (required)" value={reason}
                editable={!busy} onChangeText={value => { setReason(value); setError('') }} multiline maxLength={1000}
                className="rounded-xl border border-slate-300 p-3 text-base text-slate-900" />
            </>}
            <Pressable accessibilityRole="button" disabled={blocked || (!pending && !ready)} onPress={review}
              className={pending ? 'items-center rounded-xl bg-red-700 p-3 disabled:opacity-50' :
                'items-center rounded-xl bg-teal-700 p-3 disabled:opacity-50'}>
              {busy && request.current ? <ActivityIndicator color="white" /> : <Text className="font-semibold text-white">{title}</Text>}
            </Pressable>
            {!pending && <Pressable disabled={busy} onPress={reset}><Text className="py-2 text-center">Cancel</Text></Pressable>}
          </>}
      {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
    </View>
  )
}
