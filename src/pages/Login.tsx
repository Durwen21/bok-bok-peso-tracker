import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { Mascot } from '@/components/Mascot'
import { Banner, Button, TextField } from '@/components/ui'
import { isConfigured } from '@/lib/supabase'

export function Login() {
  const { session, loading, signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!loading && session) return <Navigate to="/" replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password) {
      setError('Enter your email and password.')
      return
    }
    setBusy(true)
    setError(null)
    setError(await signIn(email, password))
    setBusy(false)
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-10">
      <div className="relative mx-auto mb-2 flex w-full justify-center">
        <div aria-hidden="true" className="absolute left-1/2 top-[6%] aspect-square w-[85%] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--avo-mid)_38%,transparent)_0%,transparent_64%)]" />
        <Mascot pose="desk" size={190} className="relative" />
      </div>
      <h1 className="text-center font-display text-[30px] font-semibold leading-9 text-ink">Bok-Bok Peso Tracker</h1>
      <p className="mt-1 text-center text-sm font-bold text-ink-2">Sign in to your ledger.</p>

      {!isConfigured && (
        <div className="mt-6">
          <Banner>
            The app isn&rsquo;t connected to Supabase yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (locally in
            .env.local, on Vercel in the project&rsquo;s environment variables), then restart or redeploy so they are picked up.
          </Banner>
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="panel mt-6 space-y-4 p-5">
        <TextField label="Email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <Banner>{error}</Banner>}
        <Button type="submit" variant="primary" block loading={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </main>
  )
}
