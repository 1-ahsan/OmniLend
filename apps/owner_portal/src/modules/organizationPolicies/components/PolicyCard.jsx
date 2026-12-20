export function policyTime(value, zone) {
  if (!zone) return new Date(value).toISOString()
  return new Date(value).toLocaleString('en-GB', { timeZone: zone, timeZoneName: 'short' })
}
