import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { Mascot } from '@/components/Mascot'
import { Banner, Button, TextField } from '@/components/ui'
import { cleanName, NAME_MAX } from '@/lib/profile'

/** First-run personalization. One question, skippable. */
export function Welcome() {
  const { profile, saveProfile } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState(profile.name)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'save' | 'skip' | null>(null)

  if (profile.onboarded && !busy) return <Navigate to="/" replace />

  async function finish(value: string, mode: 'save' | 'skip') {
    setBusy(mode)
    setError(null)
    const err = await saveProfile(value)
    if (err) {
      setError(err)
      setBusy(null)
      return
    }
    navigate('/', { replace: true })
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const clean = cleanName(name)
    if (!clean) {
      setError('Enter a name, or skip for now.')
      return
    }
    void finish(clean, 'save')
  }

  const clean = cleanName(name)

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-10">
      <div className="relative mx-auto mb-2 flex w-full justify-center">
        <div aria-hidden="true" className="absolute left-1/2 top-[6%] aspect-square w-[85%] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--avo-mid)_38%,transparent)_0%,transparent_64%)]" />
        <Mascot pose="wave" size={180} className="relative" />
      </div>
      <h1 className="text-center font-display text-[30px] font-semibold leading-9 text-ink">
        {clean ? `Welcome, ${clean}!` : 'Welcome!'}
      </h1>
      <p className="mt-1 text-center text-sm font-bold text-ink-2">I&rsquo;m Bok-Bok. Let&rsquo;s make this ledger yours.</p>

      <form onSubmit={onSubmit} noValidate className="panel mt-6 space-y-4 p-5">
        <TextField
          label="What should we call you?"
          autoComplete="given-name"
          autoCapitalize="words"
          autoFocus
          maxLength={NAME_MAX}
          helper="Only used to greet you. You can change it later in Settings."
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            if (error) setError(null)
          }}
        />
        {error && <Banner>{error}</Banner>}
        <Button type="submit" variant="primary" block loading={busy === 'save'} disabled={busy === 'skip'}>
          {busy === 'save' ? 'Saving…' : 'Continue'}
        </Button>
        <Button type="button" variant="text" block loading={busy === 'skip'} disabled={busy === 'save'} onClick={() => void finish('', 'skip')}>
          Skip for now
        </Button>
      </form>
    </main>
  )
}
