import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { ChevronRight } from 'lucide-react-native'
import { categories } from '../services/employeeService'

export default function EmployeeCard({ item, branch }) {
  const manager = item.role === 'manager'
  return (
    <Pressable accessibilityRole="button" className="mb-3 flex-row items-center rounded-2xl border border-slate-200 bg-white p-4 active:bg-teal-50"
      onPress={() => router.push({ pathname: manager ? '/managers/[id]' : '/employees/[id]', params: { id: item.id } })}>
      <View className="flex-1 gap-1">
        <Text className="text-lg font-bold text-slate-900">{item.name}</Text>
        <Text className="font-medium text-teal-800">{categories[item.role]} · {item.employment}</Text>
        <Text className={item.designationId ? 'text-slate-700' : 'font-medium text-amber-800'}>
          {item.designationId ? item.designation || 'Designation unavailable' : 'Unresolved legacy designation'}
        </Text>
        <Text className="text-slate-600">{item.branchId ? branch || 'Branch unavailable' : 'Unassigned'}</Text>
        {!!item.phone && <Text>{item.phone}</Text>}
        {!!item.email && <Text>{item.email}</Text>}
      </View>
      <ChevronRight size={20} color="#0f766e" />
    </Pressable>
  )
}
