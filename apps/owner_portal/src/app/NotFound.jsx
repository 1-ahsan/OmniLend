import { Link } from 'react-router'

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-content-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">404 · Page not found</h1>
      <Link className="text-teal-700 underline" to="/" replace>Return to Owner Portal</Link>
    </main>
  )
}
