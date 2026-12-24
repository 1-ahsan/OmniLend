import { useBranches } from '../../branches/useBranches'
import DesignationForm from '../components/DesignationForm'

export default function CreateDesignation() {
  const branches = useBranches(undefined, false)
  return <DesignationForm branches={branches} />
}
