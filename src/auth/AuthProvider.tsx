import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { cleanName, profileOf, type Profile } from '@/lib/profile'
import { supabase } from '@/lib/supabase'

interface AuthState {
  session: Session | null
  /** true until the first session check completes */
  loading: boolean
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  profile: Profile
  /** Save the display name ('' = skip / clear). Resolves to an error message or null. */
  saveProfile: (name: string) => Promise<string | null>
  /** Mark onboarding as not done so the welcome screen shows again (the name is kept). */
  resetOnboarding: () => Promise<string | null>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      // Never leave one user's cached rows in memory after sign-out.
      if (event === 'SIGNED_OUT') qc.clear()
      setSession(next)
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [qc])

  const value = useMemo<AuthState>(
    () => ({
      session,
      loading,
      async signIn(email, password) {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (!error) return null
        // Don't reveal which half was wrong.
        return error.status === 400 ? 'Email or password is incorrect.' : 'Couldn’t sign in. Check your connection and try again.'
      },
      async signOut() {
        await supabase.auth.signOut()
      },
      profile: profileOf(session?.user.user_metadata),
      async saveProfile(name) {
        const { data, error } = await supabase.auth.updateUser({
          data: { display_name: cleanName(name), onboarded: true },
        })
        if (error) return 'Couldn’t save your name. Check your connection and try again.'
        if (data.user) setSession((s) => (s ? { ...s, user: data.user } : s))
        return null
      },
      async resetOnboarding() {
        const { data, error } = await supabase.auth.updateUser({ data: { onboarded: false } })
        if (error) return 'Couldn’t reset the welcome. Check your connection and try again.'
        if (data.user) setSession((s) => (s ? { ...s, user: data.user } : s))
        return null
      },
    }),
    [session, loading],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
