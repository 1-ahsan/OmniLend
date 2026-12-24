import { useOnReturn } from '../../../drafts/useFormDraft'
import Compensation from '../../employees/components/Compensation'
import AccountActions from '../components/AccountActions'
import BranchAssignment from '../components/BranchAssignment'
import EmploymentActions from '../components/EmploymentActions'
import TemporaryCredentials from '../components/TemporaryCredentials'
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useLocalSearchParams } from 'expo-router'
import { ChevronRight, Pencil } from 'lucide-react-native'
import LoadFeedback from '../../../components/LoadFeedback'
import { Contact, ManagerHeading } from '../components/ManagerCard'
import { useManagerActions, useManagers } from '../useManagers'

function Section({ title, children }) {
  return (
    <View className="gap-3 rounded-2xl border border-slate-200 bg-white p-4">
      <Text accessibilityRole="header" className="text-lg font-semibold text-slate-900">{title}</Text>
      {children}
    </View>
  )
}

function BranchLink({ branch }) {
  if (!branch.id) return <Text className="text-base text-slate-600">{branch.name}</Text>
  return (
    <Pressable accessibilityRole="link" className="flex-row items-center gap-2 py-2"
      onPress={() => router.navigate({ pathname: '/branches/[id]', params: { id: branch.id } })}>
      <Text className="flex-1 text-base font-semibold text-teal-700">{branch.name}</Text>
      <ChevronRight size={18} color="#0f766e" />
    </Pressable>
  )
}

function History({ title, events, transfers }) {
  function branchTime(value) {
    const transfer = transfers?.find(item => item.status === 'completed' && item.effectiveAt === value)
    return transfer?.effectiveLabel ?? new Date(value).toLocaleString()
  }
  return (
    <Section title={title}>
      {!events?.length && <Text className="text-slate-600">{events ? 'No records available.' : 'History unavailable.'}</Text>}
      {events?.map(event => (
        <View key={event.id} className="gap-1 border-t border-slate-100 pt-2">
          {event.branch ? <>
            <BranchLink branch={event.branch} />
            <Text className="text-slate-600">{branchTime(event.from)} – {event.to ? branchTime(event.to) : 'Present'}</Text>
          </> : <>
            <Text className="font-medium capitalize text-slate-800">{event.previous ? event.previous + ' → ' : ''}{event.status}</Text>
            <Text className="text-slate-600">{new Date(event.at).toLocaleString()}</Text>
            {event.status === 'terminated' && <>
              <Text>Reason · {event.reason || 'Unavailable'}</Text>
              <Text>Recorded by · {event.actor || 'Unavailable'}</Text>
            </>}
          </>}
        </View>
      ))}
    </Section>
  )
}

export default function ManagerDetails() {
  const { id } = useLocalSearchParams()
  const state = useManagers(id ?? '')
  useOnReturn(state.reload)
  const manager = state.rows?.[0]
  const actions = useManagerActions(manager, state)
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={manager &&
        <RefreshControl refreshing={state.refreshing} onRefresh={actions.busy ? undefined : state.reload} />}>
        <LoadFeedback state={state} label="Loading manager" />
        {manager && <>
          <View className="gap-4 rounded-2xl border border-slate-200 bg-white p-4">
            <ManagerHeading manager={manager} />
            <Contact manager={manager} />
            <Text>CNIC · {manager.cnic || 'Unavailable'}</Text>
            <Pressable accessibilityRole="button" disabled={actions.disabled}
              onPress={() => router.push({ pathname: '/managers/edit', params: { id: manager.id } })}
              className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-50 p-3 active:bg-teal-100">
              <Pencil size={18} color="#0f766e" />
              <Text className="font-semibold text-teal-700">Edit manager</Text>
            </Pressable>
          </View>
          <Section title="Employment">
            <Text>Status · {manager.employment}</Text>
            <Text>Designation · {manager.designation}</Text>
            <Text>Joined · {manager.joined || 'Unavailable'}</Text>
          </Section>
          <Section title="Employment Actions">
            <EmploymentActions key={manager.id + manager.employment} manager={manager} disabled={actions.disabled} onAction={actions.lifecycle} />
          </Section>
          <Section title="Account Management">
            <AccountActions manager={manager} disabled={actions.disabled} onAction={actions.lifecycle} />
          </Section>
          <Section title="Compensation">
            <Compensation key={manager.id} person={manager} state={state} designation={manager.designation}
              branch={manager.branch.name} busy={actions.busy} lock={actions.lockSalary} unlock={actions.release} />
          </Section>
          <Section title="Branch assignment">
            <Text className="font-medium text-slate-600">Current branch</Text>
            <BranchLink branch={manager.branch} />
            <BranchAssignment key={manager.id + manager.employment} manager={manager} state={state} actions={actions} />
          </Section>
          <History title="Employment history" events={state.employmentHistory} />
          <History title="Branch assignment history" events={state.branchHistory} transfers={state.transfers} />
        </>}
      </ScrollView>
      {!!actions.busy && <View className="absolute inset-0 items-center justify-center bg-white/60">
        <ActivityIndicator accessibilityLabel="Updating manager" size="large" color="#0f766e" />
      </View>}
      <TemporaryCredentials ref={actions.presentation} onDismiss={actions.release} />
    </SafeAreaView>
  )
}
