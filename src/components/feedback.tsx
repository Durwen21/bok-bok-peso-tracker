import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

interface Toast {
  id: number
  message: string
}

interface FeedbackState {
  /** Announce a short confirmation. Auto-dismisses; never steals focus. */
  toast: (message: string) => void
  /** Id of the row that was just saved, for the brief highlight. */
  highlightId: string | null
  markSaved: (id: string) => void
}

const FeedbackContext = createContext<FeedbackState | null>(null)

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const [highlightId, setHighlightId] = useState<string | null>(null)
  const seq = useRef(0)
  const timers = useRef<number[]>([])

  useEffect(() => () => timers.current.forEach(window.clearTimeout), [])

  const toast = useCallback((message: string) => {
    const id = ++seq.current
    setToasts((t) => [...t.slice(-1), { id, message }])
    timers.current.push(window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000))
  }, [])

  const markSaved = useCallback((id: string) => {
    setHighlightId(id)
    timers.current.push(window.setTimeout(() => setHighlightId((cur) => (cur === id ? null : cur)), 1500))
  }, [])

  const value = useMemo(() => ({ toast, highlightId, markSaved }), [toast, highlightId, markSaved])

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {/* Top of the screen on phones: at the bottom it covered the Add menu, so a second expense had to wait. */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed inset-x-0 top-[calc(1rem+env(safe-area-inset-top))] z-[80] flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:top-auto"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="anim-scrim rounded-full bg-ink px-5 py-3 text-sm font-bold text-paper shadow-[var(--soft)]"
          >
            {t.message}
          </div>
        ))}
      </div>
    </FeedbackContext.Provider>
  )
}

export function useFeedback(): FeedbackState {
  const ctx = useContext(FeedbackContext)
  if (!ctx) throw new Error('useFeedback must be used inside <FeedbackProvider>')
  return ctx
}
