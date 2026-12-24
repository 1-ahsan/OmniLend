import { Text, View } from 'react-native'
import { policyStatus, salaryRange } from '../salaryPolicy'

export function policyTime(value, zone) {
  if (!zone) return new Date(value).toISOString()
  return new Date(value).toLocaleString('en-GB', { timeZone: zone, timeZoneName: 'short' })
}

export function salaryPolicyLabel(data) {
  if (data.label === 'Inherited tenant default') return 'Inherited organization default'
  if (data.label === 'Tenant default') return 'Organization default'
  return data.label
}

export function Applicable({ data, zone }) {
  return (
    <View className="gap-2 rounded-xl bg-teal-50 p-4">
      <Text className="font-semibold text-teal-900">Applicable now · {salaryPolicyLabel(data)}</Text>
      <Text>{salaryRange(data.row)}</Text>
      {data.row.effective_from && <Text>From {policyTime(data.row.effective_from, zone)}</Text>}
      {data.row.effective_to && <Text>Until {policyTime(data.row.effective_to, zone)}</Text>}
    </View>
  )
}

export default function PolicyCard({ browse, row, designation, branchName, details, zone, now }) {
  const branch = row.designation_branch ?? designation?.branch_id
  const date = value => policyTime(value, zone)
  const status = !row.cancelled_at && !Number.isFinite(now) ? 'Status unavailable' : policyStatus(row, now)
  return (
    <View className="gap-2 rounded-2xl border border-slate-200 bg-white p-4">
      <View className="flex-row justify-between gap-2">
        <Text className="flex-1 font-medium text-slate-600">{row.designation_id ? 'Designation-specific' : 'Organization default'}</Text>
        <Text className="font-semibold text-teal-700">{status === 'Ended' ? 'Expired' : status}</Text>
      </View>
      <Text className="text-lg font-bold text-slate-900">
        {row.designation_id ? designation?.name ?? 'Designation unavailable' : 'All designations without an override'}
      </Text>
      {designation && <Text>{designation.is_system ? 'System' : 'Custom'} · {branch ? 'Branch · ' + (branchName ?? 'Unavailable') : 'Organization-wide'}</Text>}
      <Text>Salary range · {salaryRange(row)}</Text>
      <Text>{row.cancelled_at ? 'Planned start' : 'Effective from'} · {date(row.effective_from)}</Text>
      {(details || !!row.effective_to) && <Text>Effective until · {row.effective_to ? date(row.effective_to) : 'No end date'}</Text>}
      {browse && <Text className="font-semibold text-teal-700">View details</Text>}
      {details && <>
        {row.created_at && <Text>Created · {date(row.created_at)}</Text>}
        {!!row.cancelled_at && <Text>Cancelled · {date(row.cancelled_at)} · Never applied</Text>}
        {!!row.reset_mode && <Text>Reset · Scheduled versions {row.reset_mode === 'cancel' ? 'cancelled' : 'preserved'}</Text>}
        {!!row.reset_reason && <Text>Reason · {row.reset_reason}</Text>}
        {(row.reset_mode || row.cancelled_at) && row.original_effective_to !== undefined &&
          <Text>Original end · {row.original_effective_to ? date(row.original_effective_to) : 'Open-ended'}</Text>}
      </>}
    </View>
  )
}
