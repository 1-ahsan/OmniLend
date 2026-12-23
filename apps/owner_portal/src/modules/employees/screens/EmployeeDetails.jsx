import { useOnReturn } from '../../../drafts/useFormDraft'
import Compensation from '../components/Compensation'
import OperatorAccount from '../components/OperatorAccount'
import EmployeeEmployment from '../components/EmployeeEmployment'
import EmployeeTransfers from '../components/EmployeeTransfers'
import { snapshot } from '../../auth/session'
import { useRef, useState } from 'react'
import DesignationManagement from '../components/DesignationManagement'
import { Pencil } from 'lucide-react-native'
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import { Redirect, router, usePreventRemove, useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import LoadFeedback from '../../../components/LoadFeedback'
import TransferHistory from '../../managers/components/TransferHistory'
import { Contact } from '../../managers/components/ManagerCard'
import { categories } from '../services/employeeService'
import { useEmployees } from '../useEmployees'

function Section({ title, children }) {
  return (
    <View className="gap-2 rounded-2xl border border-slate-200 bg-white p-4">
      <Text accessibilityRole="header" className="text-lg font-bold text-slate-900">{title}</Text>
      {children}
    </View>
  )
}

function History({ title, events, describe }) {
  return (
    <Section title={title}>
      {!events?.length && <Text>{events ? 'No records available.' : 'History unavailable.'}</Text>}
      {events?.map(event => (
        <View key={event.id} className="gap-1 rounded-xl bg-slate-50 p-3">
          <Text className="font-medium text-slate-900">{describe(event)}</Text>
          <Text>{new Date(event.effective_at ?? event.effective_from).toLocaleString()}
            {event.effective_from && (event.effective_to ? ' – ' + new Date(event.effective_to).toLocaleString() : ' – Present')}</Text>
          {!!event.reason && <Text className="text-slate-600">{event.reason}</Text>}
        </View>
      ))}
    </Section>
  )
}

export default function EmployeeDetails() {
  const { id } = useLocalSearchParams()
  const [busy, setBusy] = useState(false)
  const locked = useRef(false)
  function lock() {
    if (locked.current) return false
    locked.current = true
    setBusy(true)
    return true
  }
  function unlock() {
    locked.current = false
    setBusy(false)
  }
  usePreventRemove(busy, ({ repeat }) => { if (!snapshot().session) repeat() })
  const state = useEmployees(id ?? '')
  useOnReturn(state.reload)
  const person = state.data
  if (person?.role === 'manager') return <Redirect href={{ pathname: '/managers/[id]', params: { id: person.id } }} />
  const branches = new Map(state.branches.map(row => [row.id, row.branch_name]))
  const branch = key => ({ name: key ? branches.get(key) || 'Branch unavailable' : 'Unassigned' })
  const designation = key => key ? state.names?.get(key)?.name || 'Designation unavailable' : 'Unresolved legacy designation'
  const transfers = person?.transfers?.map(event => ({
    ...event, source: branch(event.sourceId), destination: branch(event.destinationId),
  }))
  const history = transfers?.filter(item => item.status !== 'pending')
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={!busy && person &&
        <RefreshControl refreshing={state.refreshing} onRefresh={state.reload} />}>
        <LoadFeedback state={busy ? { ...state, invalid: true } : state} label="Loading employee" />
        {person && <>
          <Section title={person.name}>
            <Contact manager={person} />
            <Pressable disabled={busy || state.refreshing} accessibilityRole="button" onPress={() => router.push({ pathname: '/employees/edit', params: { id: person.id } })}
              className="flex-row items-center gap-2 py-2">
              <Pencil color="#0f766e" size={17} /><Text className="font-semibold text-teal-700">Edit profile</Text>
            </Pressable>
            <Text>CNIC · {person.cnic || 'Unavailable'}</Text>
          </Section>
          <Section title="Employment">
            <Text className="font-semibold text-teal-800">{categories[person.role]} · {person.employment}</Text>
            <Text>Joined · {person.joined || 'Unavailable'}</Text>
          </Section>
          <Section title="Compensation">
            <Compensation key={person.id} person={person} state={state} designation={designation(person.designationId)}
              branch={branch(person.branchId).name} busy={busy} lock={lock} unlock={unlock} />
          </Section>
          <Section title={person.employment === 'terminated' ? 'Rehire' : 'Employment actions'}>
            <EmployeeEmployment key={[person.id, person.employment, person.role, person.branchId, person.designationId].join()}
              person={person} state={state} busy={busy} lock={lock} unlock={unlock} />
          </Section>
          {person.role === 'operator' && (
            <Section title="Account management">
              <OperatorAccount key={person.id} person={person} state={state} busy={busy} lock={lock} unlock={unlock} />
            </Section>
          )}
          <Section title="Branch assignment and transfers">
            <EmployeeTransfers key={[person.id, person.branchId, person.designationId, person.employment].join()}
              person={person} state={state} transfers={transfers} branch={branch} designation={designation}
              busy={busy} lock={lock} unlock={unlock} />
          </Section>
          <Section title="Designation management">
            <DesignationManagement key={[person.id, person.designationId, person.branchId, person.role, person.employment].join()}
              person={person} current={designation(person.designationId)}
              busy={busy} lock={lock} unlock={unlock} refreshing={state.refreshing || !!state.error} />
          </Section>
          <History title="Employment history" events={person.employmentHistory}
            describe={e => e.previous_status ? e.previous_status + ' → ' + e.new_status : e.new_status} />
          <History title="Designation history" events={person.designationHistory}
            describe={e => (e.previous_designation_id ? designation(e.previous_designation_id) + ' → ' : '') + designation(e.new_designation_id)} />
          <History title="Branch assignment history" events={person.branchHistory} describe={e => branch(e.branch_id).name} />
          <Section title="Transfer history">
            {history?.length ? <TransferHistory transfers={history} designation={designation} /> :
              <Text>{history ? 'No past transfers.' : 'Transfer history unavailable.'}</Text>}
          </Section>
        </>}
      </ScrollView>
    </SafeAreaView>
  )
}
