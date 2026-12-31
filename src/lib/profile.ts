// Personalization: the display name and a neutral time-of-day greeting.
// Stored in Supabase auth user_metadata, so it follows the user across devices and needs no table.

export const NAME_MAX = 40

/** Trim, collapse inner whitespace, cap length. Returns '' when nothing usable is left. */
export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim()
}

export interface Profile {
  /** '' when the user skipped or never set one */
  name: string
  /** true once the welcome screen was completed or skipped */
  onboarded: boolean
}

export function profileOf(meta: Record<string, unknown> | undefined | null): Profile {
  const name = typeof meta?.display_name === 'string' ? cleanName(meta.display_name) : ''
  // An explicit flag wins (a reset sets it false while keeping the name); older rows fall back to "has a name".
  const onboarded = typeof meta?.onboarded === 'boolean' ? meta.onboarded : name !== ''
  return { name, onboarded }
}

export function greetingFor(now: Date = new Date()): string {
  const h = now.getHours()
  if (h < 5) return 'Hello'
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

/** "Good afternoon, Ana" or just "Good afternoon" when there is no name. No exclamation near money. */
export function greetingLine(name: string, now: Date = new Date()): string {
  return name ? `${greetingFor(now)}, ${name}` : greetingFor(now)
}
