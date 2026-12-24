import { useRef, useState } from 'react'
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Power, Trash2 } from 'lucide-react-native'
import { changeBranchLifecycle } from '../services/branchService'
import { refreshBranches } from '../useBranches'
import { snapshot } from '../../auth/session'

const actions = {
  active: {
    label: 'Activate', success: 'Branch activated',
    description: 'This branch will be marked active. Staff assignments will stay unchanged.',
  },
  inactive: {
    label: 'Deactivate', success: 'Branch deactivated',
    description: 'This branch will be marked inactive and still count toward your branch limit. Active staff may need reassignment first.',
  },
  delete: {
    label: 'Delete', success: 'Branch deleted',
    description: 'This removes the branch from the list. Its code stays reserved and you cannot restore it here. Settle outstanding balances and reassign active staff first.',
  },
}

export default function BranchActions({ branch, refreshing, busy, setBusy }) {
  const lock = useRef(false)
  const [error, setError] = useState('')
  const nextStatus = branch.status === 'active' ? 'inactive' : 'active'

  function confirm(target) {
    if (lock.current || busy || refreshing) return
    lock.current = true
    const action = actions[target]
    const session = snapshot().session
    let submitted = false
    function cancel() {
      if (!submitted) lock.current = false
    }
    async function submit() {
      if (submitted || !lock.current || !session || session !== snapshot().session) return
      submitted = true
      setBusy(true)
      setError('')
      let saved
      try {
        saved = await changeBranchLifecycle(branch, target)
      } catch (err) {
        if (err.status === 401 || session !== snapshot().session) return
        if (target === 'delete') {
          Alert.alert('Could not delete branch', err.message || 'Refresh the branch and try again.', [{ text: 'OK' }])
        } else {
          setError(err.message)
        }
        return
      } finally {
        setBusy(false)
        lock.current = false
      }
      if (session !== snapshot().session) return
      if (target === 'delete') {
        refreshBranches()
        router.dismissTo('/branches')
      } else {
        refreshBranches(saved.id)
      }
      Alert.alert(action.success, branch.branch_name)
    }
    Alert.alert(action.label + ' ' + branch.branch_name + '?', action.description, [
      { text: 'Cancel', style: 'cancel', onPress: cancel },
      { text: action.label, style: target === 'delete' ? 'destructive' : 'default', onPress: submit },
    ], { cancelable: true, onDismiss: cancel })
  }

  if (branch.deleted_at || !['active', 'inactive'].includes(branch.status)) return null
  return (
    <View className="mt-4 gap-3 rounded-2xl border border-slate-200 bg-white p-5">
      <Text className="text-lg font-semibold text-slate-900">Branch actions</Text>
      <Pressable accessibilityRole="button" disabled={busy || refreshing} onPress={() => confirm(nextStatus)}
        className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-50 p-3 active:bg-teal-100 disabled:opacity-50">
        <Power size={18} color="#0f766e" />
        <Text className="font-semibold text-teal-700">{actions[nextStatus].label} branch</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy || refreshing} onPress={() => confirm('delete')}
        className="flex-row items-center justify-center gap-2 rounded-xl border border-red-200 p-3 active:bg-red-50 disabled:opacity-50">
        <Trash2 size={18} color="#b91c1c" />
        <Text className="font-semibold text-red-700">Delete branch</Text>
      </Pressable>
      {busy && <ActivityIndicator accessibilityLabel="Updating branch" color="#0f766e" />}
      {!!error && <Text accessibilityRole="alert" className="text-base text-red-700">{error}</Text>}
    </View>
  )
}
