import { Text } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import DesignationForm from '../components/DesignationForm'
import { getDesignation } from '../services/designationService'
import { useDesignationBranch, useDesignationResource } from '../useDesignations'

export default function EditDesignation() {
  const { id } = useLocalSearchParams()
  const state = useDesignationResource(id ?? '', getDesignation, 'this designation')
  const item = state.data
  const branch = useDesignationBranch(item?.branch_id)
  if (item?.is_system === false) return <DesignationForm key={item.id} item={item} branch={branch} />
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, padding: 16 }}>
      <LoadFeedback state={state} label="Loading designation" />
      {item && <Text className="text-slate-700">System designations cannot be edited.</Text>}
    </SafeAreaView>
  )
}
