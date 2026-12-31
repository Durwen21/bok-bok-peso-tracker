import { ChevronRight, Download, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { Sheet } from '@/components/Sheet'
import { Banner, Button, PageTitle, TextField } from '@/components/ui'
import { clearAllServerData } from '@/data/api'
import { cleanName, NAME_MAX } from '@/lib/profile'
import { clearDevice } from '@/pwa/clearDevice'
import { IosInstallSteps } from '@/pwa/IosInstallSteps'
import { usePwa } from '@/pwa/PwaProvider'

const CHECK_TEXT = {
  idle: '',
  checking: 'Checking…',
  latest: 'You have the latest version.',
  found: 'A new version was found and is ready.',
  failed: 'Could not check. Are you online?',
} as const

function AppSection() {
  const { updateReady, check, checkForUpdate, applyUpdate, install, promptInstall } = usePwa()
  const [steps, setSteps] = useState(false)
  const [applying, setApplying] = useState(false)
  const built = new Date(__BUILD_TIME__).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })

  return (
    <section className="panel mt-6" aria-labelledby="app-h">
      <h2 id="app-h" className="text-sm font-bold text-ink-2">App</h2>

      <div className="mt-2 flex items-center justify-between gap-3">
        <div>
          <p className="text-[15px] font-bold text-ink">Version {__APP_VERSION__}</p>
          <p className="text-xs font-bold text-ink-2">Built {built}</p>
        </div>
        {updateReady ? (
          <Button
            variant="primary"
            loading={applying}
            onClick={() => {
              setApplying(true)
              void applyUpdate()
            }}
          >
            <RefreshCw size={16} strokeWidth={2.25} aria-hidden="true" /> Update now
          </Button>
        ) : (
          <Button variant="secondary" loading={check === 'checking'} onClick={() => void checkForUpdate()}>
            Check for updates
          </Button>
        )}
      </div>
      <p className="mt-2 min-h-5 text-sm font-bold text-ink-2" role="status">
        {updateReady ? 'A new version is ready. Updating reloads the app.' : CHECK_TEXT[check]}
      </p>

      <div className="mt-4 border-t-2 border-sunken pt-4">
        <p className="text-[15px] font-bold text-ink">Install app</p>
        {install === 'installed' && <p className="mt-1 text-sm font-bold text-ink-2">Installed on this device.</p>}
        {install === 'unavailable' && (
          <p className="mt-1 text-sm font-bold text-ink-2">
            Your browser has not offered installation. Try the browser menu (Install app or Add to Home Screen).
          </p>
        )}
        {(install === 'prompt' || install === 'ios') && (
          <Button
            variant="secondary"
            className="mt-2"
            onClick={() => (install === 'prompt' ? void promptInstall() : setSteps(true))}
          >
            <Download size={16} strokeWidth={2.25} aria-hidden="true" />
            {install === 'prompt' ? 'Install' : 'How to install'}
          </Button>
        )}
      </div>
      <IosInstallSteps open={steps} onOpenChange={setSteps} />
    </section>
  )
}

function ClearData() {
  const { signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run() {
    setBusy(true)
    setError(null)
    try {
      await clearAllServerData()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not clear your data.')
      setBusy(false)
      return
    }
    // Server is wiped. From here on, device cleanup is best effort.
    try {
      await signOut()
    } catch {
      /* the stored session is removed below anyway */
    }
    await clearDevice()
    window.location.replace('/login')
  }

  return (
    <section className="panel mt-6" aria-labelledby="danger-h">
      <h2 id="danger-h" className="text-sm font-bold text-danger">Danger zone</h2>
      <p className="mt-1 text-sm font-bold text-ink-2">
        Permanently deletes all your accounts, transactions and transfers, resets categories to the defaults, and clears this device.
      </p>
      <Button
        variant="destructive"
        className="mt-3"
        onClick={() => {
          setTyped('')
          setError(null)
          setOpen(true)
        }}
      >
        <Trash2 size={16} strokeWidth={2.25} aria-hidden="true" /> Clear all data
      </Button>

      <Sheet open={open} onOpenChange={(o) => !busy && setOpen(o)} title="Clear all data?" description="This permanently deletes your data">
        <div className="space-y-4 px-5 pb-8 pt-2">
          <p className="text-[15px] font-bold text-ink">
            This cannot be undone. Your accounts, transactions and transfers are erased from the server, so other devices lose them too.
            You will be signed out.
          </p>
          <TextField
            label="Type DELETE to confirm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
          {error && <Banner>{error}</Banner>}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="destructive-solid" loading={busy} disabled={typed !== 'DELETE'} onClick={() => void run()}>
              Delete everything
            </Button>
          </div>
        </div>
      </Sheet>
    </section>
  )
}

function NameForm() {
  const { profile, saveProfile } = useAuth()
  const [name, setName] = useState(profile.name)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const dirty = cleanName(name) !== profile.name

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const err = await saveProfile(name)
    setBusy(false)
    if (err) setMsg({ text: err, ok: false })
    else {
      setName(cleanName(name))
      setMsg({ text: 'Name saved.', ok: true })
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="panel mt-6 space-y-4">
      <TextField
        label="Your name"
        autoComplete="given-name"
        maxLength={NAME_MAX}
        helper="Shown in the greeting on Home. Leave empty to hide it."
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          setMsg(null)
        }}
      />
      {msg && (msg.ok ? <p role="status" className="text-sm font-bold text-ink-2">{msg.text}</p> : <Banner>{msg.text}</Banner>)}
      <Button type="submit" variant="secondary" loading={busy} disabled={!dirty}>Save name</Button>
    </form>
  )
}

/** Shown only once the welcome has been completed or skipped; replays it from the start. */
function ReplayWelcome() {
  const { profile, resetOnboarding } = useAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!profile.onboarded) return null

  async function run() {
    setBusy(true)
    setError(null)
    const err = await resetOnboarding()
    if (err) {
      setError(err)
      setBusy(false)
      return
    }
    navigate('/welcome')
  }

  return (
    <section className="panel mt-6" aria-labelledby="welcome-h">
      <h2 id="welcome-h" className="text-sm font-bold text-ink-2">Welcome</h2>
      <p className="mt-1 text-sm font-bold text-ink-2">Go through the first-time welcome again. Your data stays as it is.</p>
      {error && <div className="mt-3"><Banner>{error}</Banner></div>}
      <Button variant="secondary" className="mt-3" loading={busy} onClick={() => void run()}>
        <RotateCcw size={16} strokeWidth={2.25} aria-hidden="true" /> Show welcome again
      </Button>
    </section>
  )
}

export function Settings() {
  const { session, signOut } = useAuth()
  return (
    <div className="rise lg:max-w-xl">
      <PageTitle>Settings</PageTitle>
      <Link to="/settings/categories" className="tx-row flex min-h-14 items-center justify-between px-4 text-[15px] font-bold text-ink">
        Categories
        <ChevronRight size={18} strokeWidth={2} className="text-ink-3" aria-hidden="true" />
      </Link>

      <NameForm />

      <ReplayWelcome />

      <AppSection />

      <section className="panel mt-6" aria-labelledby="acct-h">
        <h2 id="acct-h" className="text-sm font-bold text-ink-2">Signed in as</h2>
        <p className="mt-1 break-all text-[15px] font-bold text-ink">{session?.user.email}</p>
        <Button variant="secondary" className="mt-4" onClick={() => void signOut()}>Sign out</Button>
      </section>

      <ClearData />
    </div>
  )
}
