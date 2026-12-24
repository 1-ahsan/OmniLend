import { refreshResource } from '../designations/useDesignations'
import { refreshEmployees } from '../employees/useEmployees'
import { refreshManagers } from '../managers/useManagers'

export function refreshCalendar(scope = 'attendance') {
  refreshResource(scope)
  if (scope === 'holidays') return
  refreshResource('bonus')
  refreshEmployees(null)
  refreshManagers(null)
}
