import { Redirect, useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import LoadFeedback from '../../src/components/LoadFeedback'
import EmployeeForm from '../../src/modules/employees/components/EmployeeForm'
import { useEmployeeProfile } from '../../src/modules/employees/useEmployees'

export default function EditEmployee() {
  const { id } = useLocalSearchParams()
  const state = useEmployeeProfile(id ?? '')
  const person = state.data
  if (person?.role === 'manager') return <Redirect href={{ pathname: '/managers/[id]', params: { id: person.id } }} />
  if (person) return <EmployeeForm key={person.id} person={person} />
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, padding: 16 }}>
      <LoadFeedback state={state} label="Loading employee profile" />
    </SafeAreaView>
  )
}
