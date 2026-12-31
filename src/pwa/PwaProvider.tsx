import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { readPref, writePref } from '@/lib/prefs'
import { dismissedRecently, installMode, isIos, type InstallMode } from './install'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type CheckResult = 'idle' | 'checking' | 'latest' | 'found' | 'failed'

interface PwaState {
  /** A newer version is downloaded and waiting. Applying it reloads the page. */
  updateReady: boolean
  check: CheckResult
  checkForUpdate: () => Promise<void>
  applyUpdate: () => Promise<void>
  install: InstallMode
  promptInstall: () => Promise<void>
  /** True when the install banner should show (installable, not dismissed in the last 14 days). */
  showInstallBanner: boolean
  dismissInstallBanner: () => void
}

const PwaContext = createContext<PwaState | null>(null)
const HOUR = 3_600_000
const DISMISS_KEY = 'installDismissedAt'

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined)
  const [check, setCheck] = useState<CheckResult>('idle')
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [standalone, setStandalone] = useState(() => isStandalone())
  const [dismissed, setDismissed] = useState(() => dismissedRecently(readPref(DISMISS_KEY)))

  const {
    needRefresh: [updateReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, r) {
      registration.current = r
    },
  })

  const checkForUpdate = useCallback(async () => {
    const r = registration.current
    if (!r) {
      // No service worker (dev server, or unsupported browser): nothing to compare against.
      setCheck('failed')
      return
    }
    setCheck('checking')
    try {
      await r.update()
      // A newly found worker installs asynchronously; give it a moment to flag needRefresh.
      await new Promise((res) => setTimeout(res, 1500))
      setCheck(r.waiting || r.installing ? 'found' : 'latest')
    } catch {
      setCheck('failed') // offline, usually
    }
  }, [])

  // Look for a new version on return to the app and hourly, quietly.
  useEffect(() => {
    const quiet = () => void registration.current?.update().catch(() => {})
    const onVisible = () => document.visibilityState === 'visible' && quiet()
    document.addEventListener('visibilitychange', onVisible)
    const id = window.setInterval(quiet, HOUR)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(id)
    }
  }, [])

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setDeferred(null)
      setStandalone(true)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const install = installMode({ standalone, hasPrompt: !!deferred, ios: isIos(navigator.userAgent, navigator.maxTouchPoints) })

  const promptInstall = useCallback(async () => {
    if (!deferred) return
    await deferred.prompt()
    await deferred.userChoice
    setDeferred(null) // the event can be used once
  }, [deferred])

  const dismissInstallBanner = useCallback(() => {
    writePref(DISMISS_KEY, String(Date.now()))
    setDismissed(true)
  }, [])

  const value = useMemo<PwaState>(
    () => ({
      updateReady,
      check,
      checkForUpdate,
      applyUpdate: () => updateServiceWorker(true),
      install,
      promptInstall,
      showInstallBanner: !dismissed && (install === 'prompt' || install === 'ios'),
      dismissInstallBanner,
    }),
    [updateReady, check, checkForUpdate, updateServiceWorker, install, promptInstall, dismissed, dismissInstallBanner],
  )

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>
}

export function usePwa(): PwaState {
  const ctx = useContext(PwaContext)
  if (!ctx) throw new Error('usePwa must be used inside <PwaProvider>')
  return ctx
}
