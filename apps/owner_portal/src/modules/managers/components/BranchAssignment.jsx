import { DraftBar, useFormDraft } from '../../../drafts/useFormDraft'
import { useState } from 'react'
import { Alert, Pressable, Text, TextInput, View } from 'react-native'
import { ArrowRightLeft } from 'lucide-react-native'
import { usePendingTransfer } from '../useManagers'
import BranchSelector from './BranchSelector'
import TransferHistory from './TransferHistory'

const labels = { assign: 'Assign Branch', schedule: 'Schedule Transfer', cancel: 'Cancel Transfer' }
const consequences = {
  assign: 'The assignment takes effect immediately.',
  schedule: 'Processing starts at the next tenant-local midnight. The current branch stays in effect until the transfer succeeds.',
  cancel: 'Cancelling stops this pending move and keeps the current assignment.',
}

export default function BranchAssignment({ manager, state, actions }) {
  const [open, setOpen] = useState(false)
  const editor = useFormDraft(['manager-assignment', manager.id, manager.branchId], {
    selected: null, reason: '',
  })
  const [selected, setSelected] = editor.field('selected')
  const [reason, setReason] = editor.field('reason')
  const { disabled, busy } = actions
  const pending = state.transfers?.find(item => item.status === 'pending')
  usePendingTransfer(manager.id, pending, state.refreshing)
  if (!state.transfers) return <Text>Transfer information unavailable. Pull down to retry.</Text>

  const action = pending ? 'cancel' : manager.branchId ? 'schedule' : 'assign'
  const choices = state.branches.filter(branch => branch.status === 'active' && !branch.deleted && branch.id !== manager.branchId)
  const destination = pending?.destination ?? choices.find(branch => branch.id === selected)
  const available = pending || (manager.employment === 'active' && choices.length > 0 &&
    (!manager.branchId || manager.branch.status === 'active'))

  function close() {
    setOpen(false)
  }

  async function submit() {
    if (await actions.assign(action, pending?.id ?? destination.id, reason)) {
      if (!pending) editor.clear()
      close()
    }
  }

  function confirm() {
    if (!pending && !open) return setOpen(true)
    if (!destination) return Alert.alert('Select a destination branch.')
    if (action === 'schedule' && !reason.trim()) return Alert.alert('Enter a transfer reason.')
    const lines = [manager.name, 'Current branch · ' + manager.branch.name, 'Destination · ' + destination.name]
    if (pending) lines.push(pending.effectiveLabel)
    if (action === 'schedule') lines.push('Reason · ' + reason.trim())
    Alert.alert(labels[action] + '?', [...lines, '', consequences[action]].join('\n'), [
      { text: 'Go back', style: 'cancel' },
      { text: labels[action], onPress: submit, style: pending ? 'destructive' : 'default' },
    ])
  }

  return (
    <View className="gap-3">
      {manager.branch.code && <Text>{manager.branch.code} · {manager.branch.status}</Text>}
      {pending && <TransferHistory transfers={[pending]} />}
      {available ? <>
        {open && !pending && !busy && <>
          <DraftBar draft={editor} disabled={disabled} onDiscard={close} />
          {selected && !destination && <Text role="alert">Select an available destination branch.</Text>}
          <BranchSelector choices={choices} selected={selected} onSelect={setSelected} />
          {action === 'schedule' && <TextInput multiline maxLength={1000} value={reason} onChangeText={setReason}
            accessibilityLabel="Transfer reason" placeholder="Transfer reason (required)"
            className="rounded-xl border border-slate-300 p-3 text-base text-slate-900" />}
          <Text className="text-slate-600">{consequences[action]}</Text>
        </>}
        <Pressable accessibilityRole="button" disabled={disabled} onPress={confirm}
          className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-50 p-3 disabled:opacity-50">
          <ArrowRightLeft color="#0f766e" size={18} />
          <Text className="font-semibold text-teal-800">{labels[action]}</Text>
        </Pressable>
        {open && !pending && !busy && <Pressable accessibilityRole="button" onPress={close}>
          <Text className="text-center text-slate-600">Close selection</Text>
        </Pressable>}
      </> : <Text>{manager.employment !== 'active' ? 'Only active managers can change branches.' :
        'No available branch change. Check the current branch and available destinations.'}</Text>}
      <TransferHistory transfers={state.transfers.filter(item => item !== pending)} />
    </View>
  )
}
