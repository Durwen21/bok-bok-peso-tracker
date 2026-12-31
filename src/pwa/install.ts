// Pure helpers for the install UI, kept separate so they can be unit tested.

export type InstallMode = 'installed' | 'prompt' | 'ios' | 'unavailable'

export function isIos(ua: string, maxTouchPoints = 0): boolean {
  // iPadOS 13+ reports itself as a Mac with touch.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)
}

export function installMode(opts: { standalone: boolean; hasPrompt: boolean; ios: boolean }): InstallMode {
  if (opts.standalone) return 'installed'
  if (opts.hasPrompt) return 'prompt'
  if (opts.ios) return 'ios'
  return 'unavailable'
}

const DISMISS_DAYS = 14

export function dismissedRecently(stamp: string | null, now = Date.now()): boolean {
  const t = Number(stamp)
  return Number.isFinite(t) && t > 0 && now - t < DISMISS_DAYS * 86_400_000
}
