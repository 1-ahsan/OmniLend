import { Redirect } from 'expo-router'

// Retain old bookmarks without exposing unsupported modules.
export default function LegacyModule() {
  return <Redirect href="/more" />
}
