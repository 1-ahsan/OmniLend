import { Tabs } from 'expo-router'
import { LayoutDashboard, LayoutGrid, CircleUserRound } from 'lucide-react-native'

function tab(title, Icon) {
  return { title, tabBarIcon: ({ size, color }) => <Icon size={size} color={color} /> }
}

export default function OwnerTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: '#0f766e', tabBarInactiveTintColor: '#64748b' }}>
      <Tabs.Screen name="index" options={tab('Dashboard', LayoutDashboard)} />
      <Tabs.Screen name="more" options={tab('More', LayoutGrid)} />
      <Tabs.Screen name="profile" options={tab('Profile', CircleUserRound)} />
    </Tabs>
  )
}
