import SearchDropdown, { DropdownOptions } from '../../../components/SearchDropdown'

export default function BranchDropdown({ choices, selected, onSelect, label = 'Destination branch', disabled }) {
  const current = choices.find(row => row.id === selected)
  return <SearchDropdown label={label} placeholder="Select branch" searchLabel="Search branches"
    value={current?.name} disabled={disabled} onSelect={row => onSelect(row.id)}>
    {(query, choose) => {
      const term = query.toLowerCase()
      const rows = choices.filter(row => [row.name, row.code].some(value => value?.toLowerCase().includes(term)))
      return <DropdownOptions rows={rows} selectedId={selected} choose={choose} subtitle={row => row.code}
        empty={term ? 'No matching branches.' : 'No active branches available.'} />
    }}
  </SearchDropdown>
}
