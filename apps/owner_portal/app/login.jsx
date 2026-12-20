import { useSyncExternalStore } from 'react'
import { snapshot, subscribe } from '../src/modules/auth/session'
import LoginForm from '../src/modules/auth/LoginForm'

export default function Login() {
  const { session, notice } = useSyncExternalStore(subscribe, snapshot)
  const replace = !!session?.mustChangePassword
  return <LoginForm key={replace ? 'replace' : 'login'} replace={replace} notice={notice} />
}
