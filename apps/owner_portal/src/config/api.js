export function apiBase() {
  const url = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '')
  if (!url || !/^https?:\/\/[^/\s]+\/api$/.test(url)) {
    throw new Error('Set EXPO_PUBLIC_API_URL to the server URL ending in /api, then restart Expo.')
  }
  return url
}
