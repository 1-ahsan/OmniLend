import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { restoreSession, saveSession } from '../modules/auth/session'
import { navigation } from './navigation'
import NotFound from './NotFound'
import LoginPage from '../modules/auth/LoginPage'
import OwnerLayout from '../layouts/OwnerLayout'
import DashboardPage from '../modules/dashboard/DashboardPage'

export default function App() {
  const [session, setSession] = useState(restoreSession)

  const [notice, setNotice] = useState('')

  function updateSession(value, message = '') {
    setNotice(message)
    saveSession(value)
    setSession(value)
  }

  useEffect(() => {
    if (!session) return
    function expire() {
      updateSession(null, 'Your session expired. Please sign in again.')
    }
    function checkExpiry() {
      if (session.expiresAt <= Date.now()) expire()
    }
    function onUnauthorized(event) {
      if (event.detail === session.accessToken) expire()
    }
    const timer = setTimeout(checkExpiry, session.expiresAt - Date.now())
    window.addEventListener('owner:unauthorized', onUnauthorized)
    window.addEventListener('pageshow', checkExpiry)
    window.addEventListener('focus', checkExpiry)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('owner:unauthorized', onUnauthorized)
      window.removeEventListener('pageshow', checkExpiry)
      window.removeEventListener('focus', checkExpiry)
    }
  }, [session])

  const authorized = session && !session.mustChangePassword && session.expiresAt > Date.now()
  const home = <Navigate to={authorized ? '/dashboard' : '/login'} replace />
  return (
    <Routes>
      <Route path="/login" element={authorized ? home :
        <LoginPage notice={notice} key={session?.accessToken} token={session?.accessToken} onSession={updateSession} />
      } />
      <Route element={authorized ?
        <OwnerLayout user={session.user} logout={() => updateSession(null)} /> : home}>
        {navigation.flatMap(group => group.items).map(({ path, label }) => (
          <Route key={path} path={path} element={path === '/dashboard' ? <DashboardPage /> : (
            <section>
              <h1 className="text-2xl font-semibold">{label}</h1>
              <p className="mt-3 text-slate-600">This section is not available yet.</p>
            </section>
          )} />
        ))}
      </Route>
      <Route path="/" element={home} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
