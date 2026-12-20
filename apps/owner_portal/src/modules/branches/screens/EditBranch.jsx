import { useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Text } from 'react-native'
import { useBranches } from '../useBranches'
import { BranchFeedback } from '../components/BranchInfo'
import BranchForm from '../components/BranchForm'

export default function EditBranch() {
  const { id } = useLocalSearchParams()
  const state = useBranches(id ?? '', false)
  const branch = state.rows?.[0]
  if (branch && !branch.deleted_at) return <BranchForm key={branch.id} branch={branch} />
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, padding: 16 }}>
      <BranchFeedback state={state} />
      {branch?.deleted_at && <Text>This branch has been deleted.</Text>}
    </SafeAreaView>
  )
}
