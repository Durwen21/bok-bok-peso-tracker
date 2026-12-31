import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { AppShell } from '@/components/AppShell'
import { Skeleton } from '@/components/ui'
import { AccountDetail } from '@/pages/AccountDetail'
import { Accounts } from '@/pages/Accounts'
import { Activity } from '@/pages/Activity'
import { Budget } from '@/pages/Budget'
import { Categories } from '@/pages/Categories'
import { Home } from '@/pages/Home'
import { Login } from '@/pages/Login'
import { Settings } from '@/pages/Settings'
import { Subscriptions } from '@/pages/Subscriptions'
import { Welcome } from '@/pages/Welcome'

function RequireAuth() {
  const { session, loading, profile } = useAuth()
  const { pathname } = useLocation()
  if (loading) {
    return (
      <div className="mx-auto max-w-[640px] space-y-4 p-4" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  if (!session) return <Navigate to="/login" replace />
  // First run: ask for a name once, before the app (skippable).
  if (!profile.onboarded && pathname !== '/welcome') return <Navigate to="/welcome" replace />
  return <Outlet />
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequireAuth />}>
        <Route path="/welcome" element={<Welcome />} />
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="activity" element={<Activity />} />
          <Route path="budget" element={<Budget />} />
          <Route path="subscriptions" element={<Subscriptions />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="accounts/:id" element={<AccountDetail />} />
          <Route path="settings" element={<Settings />} />
          <Route path="settings/categories" element={<Categories />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>
    </Routes>
  )
}
