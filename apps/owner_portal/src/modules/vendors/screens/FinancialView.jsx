import { useCallback, useState } from 'react'
import { Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import DatePicker from '../../../components/DatePicker'
import LoadFeedback from '../../../components/LoadFeedback'
import BranchDropdown from '../../employees/components/BranchDropdown'
import { loadBranches } from '../../branches/services/branchService'
import { useInventory } from '../../inventory/useInventory'
import { Button } from '../../inventory/components/StockCards'
import { Pages } from '../../inventory/components/TransferCards'
import { Balance, Choice, FinancialRecord, VendorScreen } from '../components/VendorViews'
import { entryTypes, vendorFinance } from '../services/vendorService'

async function branchOptions(signal) {
  const { rows } = await loadBranches(undefined, signal, false)
  return rows.map(row => ({ id: row.id, name: row.branch_name, code: row.branch_code }))
}

const initial = { branchId: '', page: 1 }

export default function FinancialView({ section }) {
  const { id } = useLocalSearchParams()
  const [query, setQuery] = useState(initial)
  const branches = useInventory(branchOptions)
  const choices = branches.data || []
  const branch = key => choices.find(row => row.id === key)?.name || key || '—'
  const change = key => value => setQuery(old => ({ ...old, [key]: value, page: 1 }))
  // Bind visible amounts to the scope that produced them, including during filter changes.
  const load = useCallback(async signal => ({
    query, id, result: await vendorFinance(id, section, query, signal),
  }), [id, section, query])
  const state = useInventory(load)
  const data = state.data?.query === query && state.data.id === id ? state.data.result : null

  return <VendorScreen state={{ ...state, data }} refresh={() => {
    branches.refresh()
    state.refresh()
  }} filters={<>
    <LoadFeedback state={branches} label="Loading branches" />
    <BranchDropdown label="Branch" choices={[{ id: '', name: 'All branches' }, ...choices]}
      selected={query.branchId} onSelect={change('branchId')} />
    {!!query.branchId && !choices.some(row => row.id === query.branchId) && <Text>Branch · {query.branchId}</Text>}
    {section === 'ledger' && <>
      <Choice title="Entry type" options={['', ...entryTypes]} value={query.entryType} change={change('entryType')} />
      <DatePicker label="From" value={query.from} maximum={query.to} onChange={change('from')} />
      <DatePicker label="Through" value={query.to} minimum={query.from} onChange={change('to')} />
    </>}
    <View className="flex-row">
      <Button title="Clear filters" onPress={() => setQuery(initial)} />
    </View>
  </>}>
    {data && (section === 'balance'
      ? <Balance data={data} branch={branch} branchId={query.branchId} />
      : <>
          {data.rows.map(row => <FinancialRecord key={row.id} row={row} section={section} branch={branch} />)}
          <Pages data={data} change={page => setQuery({ ...query, page })} />
        </>)}
  </VendorScreen>
}
