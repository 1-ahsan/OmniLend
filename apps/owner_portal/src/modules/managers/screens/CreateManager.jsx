import { useBranches } from '../../branches/useBranches'
import ManagerForm from '../components/ManagerForm'

export default function CreateManager() {
  const state = useBranches(undefined, false)
  return <ManagerForm branchState={state} />
}
