import { useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import LoadFeedback from '../../../components/LoadFeedback'
import { useManagers } from '../useManagers'
import ManagerForm from '../components/ManagerForm'

export default function EditManager() {
  const { id } = useLocalSearchParams()
  const state = useManagers(id ?? '', true)
  const manager = state.rows?.[0]
  if (manager) return <ManagerForm key={manager.id} manager={manager} />
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, padding: 16 }}>
      <LoadFeedback state={state} label="Loading manager profile" />
    </SafeAreaView>
  )
}
