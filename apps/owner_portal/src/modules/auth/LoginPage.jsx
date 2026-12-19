import { useState } from 'react'
import { authenticate } from './authService'

export default function LoginPage({ token, onSession, notice }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(notice)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      onSession(await authenticate(new FormData(event.currentTarget), token))
    } catch (err) {
      setError(err.status === 401 ? 'Invalid email or password.' : err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-5">
      <form aria-busy={busy} onSubmit={submit} className="w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-8 text-sm font-medium shadow-sm">
        <p className="font-bold text-teal-700">OmniLend / Owner Portal</p>
        <h1 className="text-2xl font-semibold">{token ? 'Set a new password' : 'Owner sign in'}</h1>
        {token ? <p>Use 12 or more characters with letters and a number or symbol, up to 72 bytes.</p> :
          <label className="block">Email address<input required type="email" name="email" autoComplete="username" /></label>}
        <label className="block">{token ? 'New password' : 'Password'}
          <input required type="password" name="password" minLength={token ? 12 : undefined}
            autoComplete={token ? 'new-password' : 'current-password'} />
        </label>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-teal-700 py-3 font-semibold text-white hover:bg-teal-800 disabled:opacity-60">
          {busy ? 'Please wait…' : token ? 'Save password' : 'Sign in'}
        </button>
        {token && <button type="button" disabled={busy} onClick={() => onSession(null)}>Back to sign in</button>}
      </form>
    </main>
  )
}
