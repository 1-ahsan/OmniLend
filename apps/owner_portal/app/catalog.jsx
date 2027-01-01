import { useRef, useState, useSyncExternalStore } from 'react'
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router'
import { RefreshControl, ScrollView, Switch, Text, TextInput, View } from 'react-native'
import { snapshot, subscribe } from '../src/modules/auth/session'
import { canOpenDirectory } from '../src/modules/auth/ownerRoutes'
import { canViewInventory } from '../src/modules/inventory/services/inventoryService'
import { useOwnerRead } from '../src/modules/useOwnerRead'
import { canCatalog, catalogDetail, products, plans, saveCatalog, productPayload, planPayload } from '../src/modules/catalog/catalog'
import LoadFeedback from '../src/components/LoadFeedback'
import { Choice } from '../src/modules/organizationPolicies/components/PolicyChoices'
import { displayTime } from '../src/components/dateOnly'

const detail = ({ productId, planId }, signal) => catalogDetail(productId, planId, signal)
const listPlans = ({ productId }, signal) => plans(productId, signal)
const open = (productId, planId) => router.push({ pathname: '/catalog', params: { productId, ...(planId ? { planId } : {}) } })

function Terms({ row }) {
  return <>
    <Text className="text-lg font-semibold text-slate-900">{row.name}</Text>
    {row.productId ? <>
      <Text className="font-semibold text-teal-800">{row.approvalStatus}</Text>
      <Text>Base amount · {row.baseAmount}</Text>
      <Text>Monthly installment · {row.monthlyInstallment}</Text>
      <Text>Installments · {row.noOfInstallments}</Text>
      {!!row.rejectionReason && <Text>Reason · {row.rejectionReason}</Text>}
    </> : <>
      <Text className="font-semibold text-teal-800">{row.isActive ? 'Active' : 'Inactive'}</Text>
      {!!(row.company || row.model) && <Text>{[row.company, row.model].filter(Boolean).join(' · ')}</Text>}
    </>}
  </>
}

function Editor({ session, intent, close }) {
  const { kind, action, row } = intent
  const plan = kind === 'installment-plan'
  const [form, setForm] = useState(() => plan ? {
    name: row?.name ?? '', baseAmount: row?.baseAmount ?? '', monthlyInstallment: row?.monthlyInstallment ?? '',
    noOfInstallments: String(row?.noOfInstallments ?? ''),
  } : {
    name: row?.name ?? '', company: row?.company ?? '', model: row?.model ?? '', description: row?.description ?? '',
    isActive: row?.isActive ?? true, modelAttributes: JSON.stringify(row?.modelAttributes ?? {}),
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)
  usePreventRemove(saving, ({ repeat }) => { if (session !== snapshot().session) repeat() })
  async function save() {
    if (busy.current || session !== snapshot().session) return
    try {
      if (action !== 'delete') (plan ? planPayload : productPayload)(form)
    } catch (err) {
      setError(err.message)
      return
    }
    busy.current = true
    setSaving(true)
    try {
      const result = await saveCatalog({ ...intent, form })
      if (session === snapshot().session) close(result.notice, action === 'delete')
    } catch (err) {
      if (session !== snapshot().session) return
      if (err.status === 400) setError('The server rejected the values. Review the fields.')
      else close(err.status === 409 ? 'This action conflicts with the current record. Approved or used plans cannot be deleted.'
        : err.status === 403 ? 'Permission denied.' : 'Change unconfirmed. Check the refreshed catalog before trying again.')
    } finally {
      setSaving(false)
      busy.current = false
    }
  }
  function input(key, label, numeric = false) {
    return <View className="gap-1">
      <Text className="font-semibold">{label}</Text>
      <TextInput accessibilityLabel={label} value={form[key]} editable={!saving}
        multiline={['description', 'modelAttributes'].includes(key)} keyboardType={numeric ? 'decimal-pad' : 'default'}
        className="rounded-xl border border-slate-300 bg-white p-3 text-base"
        onChangeText={value => { setError(''); setForm(old => ({ ...old, [key]: value })) }} />
    </View>
  }
  return <>
    <Text className="text-lg font-semibold">{action === 'create' ? 'Create' : action === 'update' ? 'Edit' : 'Delete'} {plan ? 'plan' : 'product'}</Text>
    {action === 'delete' ? <>
      <Terms row={row} />
      <Text>{plan ? 'Confirm removal of this plan.' : 'Confirm removal. A product already in use may be deactivated.'}</Text>
    </> : <>
      {input('name', 'Name')}
      {plan ? <>
        {input('baseAmount', 'Base amount', true)}
        {input('monthlyInstallment', 'Monthly installment', true)}
        {input('noOfInstallments', 'Number of installments', true)}
        <Text>Saved terms require review. Editing an approved or used plan creates a pending copy.</Text>
      </> : <>
        {input('company', 'Company')}{input('model', 'Model')}{input('description', 'Description')}
        {input('modelAttributes', 'Model attributes (JSON object)')}
        <View className="flex-row items-center justify-between">
          <Text>Active</Text>
          <Switch accessibilityLabel="Active" disabled={saving} value={form.isActive}
            onValueChange={isActive => setForm(old => ({ ...old, isActive }))} />
        </View>
      </>}
    </>}
    {!!error && <Text accessibilityRole="alert" className="text-red-800">{error}</Text>}
    <Choice selected disabled={saving} label={saving ? 'Saving…' : action === 'delete' ? 'Confirm removal' : 'Save'} onPress={save} />
    <Choice disabled={saving} label="Cancel" onPress={() => close()} />
  </>
}

export default function Catalog() {
  const { session } = useSyncExternalStore(subscribe, snapshot)
  const { productId, planId, removed } = useLocalSearchParams()
  const [filters, setFilters] = useState({ search: '', active: 'all', page: 1 })
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(null)
  const [notice, setNotice] = useState(removed === 'plan' ? 'Plan removed.' :
    removed === 'product' ? 'Product removed or deactivated. Check inactive products for retained records.' : '')
  const kind = planId ? 'installment-plan' : 'product'
  const allowed = canCatalog(session, kind, 'view')
  const state = useOwnerRead(session, productId ? detail : products, !allowed ? null : productId ? { productId, planId } : filters)
  const showPlans = productId && !planId && canCatalog(session, 'installment-plan', 'view')
  const terms = useOwnerRead(session, listPlans, showPlans && state.data ? { productId } : null)
  const row = productId && state.data
  const edit = (action, type = kind) => {
    setNotice('')
    setEditing({ session, action, kind: type, row: action === 'create' ? null : row, productId, planId })
  }
  function refresh() {
    state.reload()
    terms.reload()
  }
  function close(message, deleted) {
    setEditing(null)
    if (!message) return
    if (deleted) {
      router.replace({ pathname: '/catalog', params: planId ? { productId, removed: 'plan' } : { removed: 'product' } })
      return
    }
    setNotice(message)
    refresh()
  }
  const editor = editing?.session === session && editing
  if (!allowed) return <Text className="p-5">Catalog access unavailable.</Text>
  return <ScrollView className="bg-slate-50" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
    refreshControl={!editor ? <RefreshControl refreshing={false} onRefresh={refresh} /> : undefined}>
    <View className="gap-3 p-5 pb-12">
      {editor ? <Editor intent={editor} session={session} close={close} /> : <>
        {!!notice && <Text accessibilityRole="alert" className="rounded-xl bg-teal-50 p-3 text-teal-900">{notice}</Text>}
        {!productId && <>
          {canCatalog(session, 'product', 'create') && <Choice selected label="New product" onPress={() => edit('create')} />}
          <TextInput accessibilityLabel="Search products" placeholder="Search products" value={search} onChangeText={setSearch}
            maxLength={180} className="rounded-xl border border-slate-300 bg-white p-3" />
          <Choice label="Search" onPress={() => setFilters({ ...filters, search, page: 1 })} />
          <View className="flex-row flex-wrap gap-2">
            {[['all', 'All'], ['true', 'Active'], ['false', 'Inactive']].map(([active, title]) =>
              <Choice key={active} label={title} selected={filters.active === active} onPress={() => setFilters({ active, search, page: 1 })} />)}
          </View>
        </>}
        <LoadFeedback state={state} label="Loading catalog" />
        {!productId && state.data && <>
          {state.data.rows.length === 0 && <Text>No matching products.</Text>}
          {state.data.rows.map(item => <View key={item.id} className="gap-2 rounded-xl bg-white p-4">
            <Terms row={item} /><Choice label="Product details" onPress={() => open(item.id)} />
          </View>)}
          <View className="flex-row items-center justify-between">
            <Choice label="Previous" disabled={filters.page === 1} onPress={() => setFilters({ ...filters, page: filters.page - 1 })} />
            <Text>Page {filters.page}</Text>
            <Choice label="Next" disabled={!state.data.more} onPress={() => setFilters({ ...filters, page: filters.page + 1 })} />
          </View>
        </>}
        {row && <>
          <View className="gap-2 rounded-xl bg-white p-4">
            <Terms row={row} />
            {!!row.description && <Text>{row.description}</Text>}
            {Object.entries(row.modelAttributes ?? {}).map(([key, value]) =>
              <Text key={key}>{key} · {typeof value === 'object' ? JSON.stringify(value) : String(value)}</Text>)}
            <Text>Updated · {displayTime(row.updatedAt)}</Text>
            {canCatalog(session, kind, 'update') && <Choice label="Edit" onPress={() => edit('update')} />}
            {canCatalog(session, kind, 'delete') && row.approvalStatus !== 'approved' &&
              <Choice label="Delete" onPress={() => edit('delete')} />}
          </View>
          {!planId && canViewInventory(session) && <Choice label="View stock" onPress={() =>
            router.push({ pathname: '/inventory', params: { productId, productName: row.name } })} />}
          {showPlans && <>
            <Text className="text-lg font-semibold">Installment plans</Text>
            {canCatalog(session, 'installment-plan', 'create') &&
              <Choice selected label="New plan" onPress={() => edit('create', 'installment-plan')} />}
            <LoadFeedback state={terms} label="Loading plans" />
            {terms.data?.length === 0 && <Text>No plans configured.</Text>}
            {terms.data?.map(plan => <View key={plan.id} className="gap-2 rounded-xl bg-white p-4">
              <Terms row={plan} /><Choice label="Plan details" onPress={() => open(productId, plan.id)} />
            </View>)}
          </>}
        </>}
        {productId && <Choice label="Back to catalog" onPress={() => router.replace('/catalog')} />}
        {['commercial-pricing', 'installment-duration'].map(resource =>
          canOpenDirectory(session, '/organization-policies/' + resource) && <Choice key={resource}
            label={resource === 'commercial-pricing' ? 'Commercial pricing' : 'Installment duration'}
            onPress={() => router.push('/organization-policies/' + resource)} />)}
      </>}
    </View>
  </ScrollView>
}
