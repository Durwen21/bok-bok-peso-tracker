// Wipes everything this device remembers about the app. Server data is cleared separately
// (public.clear_all_data); this only handles the browser side.

export async function clearDevice(): Promise<void> {
  try {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k) keys.push(k)
    }
    // Our own preferences ("ft.") and Supabase's stored session ("sb-").
    keys.filter((k) => k.startsWith('ft.') || k.startsWith('sb-')).forEach((k) => localStorage.removeItem(k))
    sessionStorage.clear()
  } catch {
    /* storage blocked: nothing to clear */
  }
  try {
    if ('caches' in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k)))
  } catch {
    /* ignore */
  }
  try {
    if ('serviceWorker' in navigator) {
      await Promise.all((await navigator.serviceWorker.getRegistrations()).map((r) => r.unregister()))
    }
  } catch {
    /* ignore */
  }
}
