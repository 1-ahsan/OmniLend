import EmployeeForm from '../../src/modules/employees/components/EmployeeForm'
import { useBranches } from '../../src/modules/branches/useBranches'

export default function CreateEmployee() {
  const branches = useBranches(undefined, false)
  return <EmployeeForm branches={branches} />
}
