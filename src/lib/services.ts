import type { SubGroup } from './budget'

/**
 * Brand logos for Subscriptions (ADR-0007). Like Account logos (lib/institutions.ts) a logo is chosen by name or by
 * picking one; the files live in /public/images/services/<id>.svg (scripts/vendor-service-logos.mjs). A service with no
 * logo shows a generic icon. The Category's `icon` stores the choice as `svc:<id>`, so quick-add tiles show it too.
 */
export interface Service {
  id: string
  name: string
  /** Lower-case names the Subscription might be called. Whole words only. */
  aliases: string[]
  group: 'video' | 'music' | 'cloud' | 'ai' | 'dev' | 'game' | 'other'
}

export const SERVICE_GROUP_LABEL: Record<Service['group'], string> = {
  video: 'Video', music: 'Music', cloud: 'Cloud', ai: 'AI', dev: 'Dev & design', game: 'Games', other: 'Other',
}

export const SERVICES: Service[] = [
  // video
  { id: 'netflix', name: 'Netflix', aliases: ['netflix'], group: 'video' },
  { id: 'youtube', name: 'YouTube', aliases: ['youtube', 'youtube premium', 'yt premium'], group: 'video' },
  { id: 'hbomax', name: 'HBO Max', aliases: ['hbo', 'hbo max', 'max'], group: 'video' },
  { id: 'appletv', name: 'Apple TV', aliases: ['apple tv', 'appletv', 'apple tv+'], group: 'video' },
  { id: 'crunchyroll', name: 'Crunchyroll', aliases: ['crunchyroll'], group: 'video' },
  // music
  { id: 'spotify', name: 'Spotify', aliases: ['spotify'], group: 'music' },
  { id: 'applemusic', name: 'Apple Music', aliases: ['apple music', 'applemusic'], group: 'music' },
  { id: 'youtubemusic', name: 'YouTube Music', aliases: ['youtube music', 'yt music'], group: 'music' },
  { id: 'deezer', name: 'Deezer', aliases: ['deezer'], group: 'music' },
  { id: 'soundcloud', name: 'SoundCloud', aliases: ['soundcloud'], group: 'music' },
  // cloud
  { id: 'icloud', name: 'iCloud', aliases: ['icloud', 'icloud+', 'apple one'], group: 'cloud' },
  { id: 'googledrive', name: 'Google Drive', aliases: ['google drive', 'google one', 'gdrive'], group: 'cloud' },
  { id: 'dropbox', name: 'Dropbox', aliases: ['dropbox'], group: 'cloud' },
  // AI
  { id: 'claude', name: 'Claude', aliases: ['claude', 'anthropic', 'claude code'], group: 'ai' },
  { id: 'codex', name: 'Codex', aliases: ['codex'], group: 'ai' },
  { id: 'openai', name: 'ChatGPT', aliases: ['chatgpt', 'chat gpt', 'openai', 'gpt'], group: 'ai' },
  { id: 'gemini', name: 'Gemini', aliases: ['gemini', 'google gemini'], group: 'ai' },
  { id: 'copilot', name: 'Copilot', aliases: ['copilot', 'github copilot'], group: 'ai' },
  { id: 'cursor', name: 'Cursor', aliases: ['cursor'], group: 'ai' },
  { id: 'perplexity', name: 'Perplexity', aliases: ['perplexity'], group: 'ai' },
  { id: 'midjourney', name: 'Midjourney', aliases: ['midjourney'], group: 'ai' },
  // dev & design
  { id: 'github', name: 'GitHub', aliases: ['github'], group: 'dev' },
  { id: 'vercel', name: 'Vercel', aliases: ['vercel'], group: 'dev' },
  { id: 'supabase', name: 'Supabase', aliases: ['supabase'], group: 'dev' },
  { id: 'figma', name: 'Figma', aliases: ['figma'], group: 'dev' },
  { id: 'notion', name: 'Notion', aliases: ['notion'], group: 'dev' },
  { id: 'adobe', name: 'Adobe', aliases: ['adobe', 'creative cloud', 'photoshop'], group: 'dev' },
  { id: 'microsoft', name: 'Microsoft 365', aliases: ['microsoft', 'microsoft 365', 'office 365', 'office'], group: 'dev' },
  // games
  { id: 'playstation', name: 'PlayStation', aliases: ['playstation', 'ps plus', 'psn', 'ps5'], group: 'game' },
  { id: 'steam', name: 'Steam', aliases: ['steam'], group: 'game' },
  { id: 'discord', name: 'Discord', aliases: ['discord', 'discord nitro', 'nitro'], group: 'game' },
  { id: 'twitch', name: 'Twitch', aliases: ['twitch'], group: 'game' },
  // other
  { id: 'grammarly', name: 'Grammarly', aliases: ['grammarly'], group: 'other' },
  { id: '1password', name: '1Password', aliases: ['1password', 'one password'], group: 'other' },
  { id: 'nordvpn', name: 'NordVPN', aliases: ['nordvpn', 'nord vpn'], group: 'other' },
  { id: 'expressvpn', name: 'ExpressVPN', aliases: ['expressvpn', 'express vpn'], group: 'other' },
  { id: 'duolingo', name: 'Duolingo', aliases: ['duolingo'], group: 'other' },
  { id: 'todoist', name: 'Todoist', aliases: ['todoist'], group: 'other' },
  { id: 'evernote', name: 'Evernote', aliases: ['evernote'], group: 'other' },
  { id: 'zoom', name: 'Zoom', aliases: ['zoom'], group: 'other' },
  { id: 'patreon', name: 'Patreon', aliases: ['patreon'], group: 'other' },
  { id: 'substack', name: 'Substack', aliases: ['substack'], group: 'other' },
]

const tokens = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9+]+/g, ' ').trim()

/** The logo that fits a Subscription's name ("Netflix", "Claude Pro"), or null. Whole words and phrases only. */
export function serviceFor(name: string): Service | null {
  const hay = ` ${tokens(name)} `
  // longer aliases first so "youtube music" wins over "youtube"
  let best: { svc: Service; len: number } | null = null
  for (const svc of SERVICES) {
    for (const a of svc.aliases) {
      const t = tokens(a)
      if (hay.includes(` ${t} `) && (!best || t.length > best.len)) best = { svc, len: t.length }
    }
  }
  return best?.svc ?? null
}

export const SERVICE_PREFIX = 'svc:'

/** A Category icon value for a service logo: 'svc:netflix'. */
export const serviceIcon = (id: string) => `${SERVICE_PREFIX}${id}`

/** The service named by a Category icon value, or null (a plain icon name, or an id no longer shipped). */
export function serviceOfIcon(icon: string): Service | null {
  if (!icon.startsWith(SERVICE_PREFIX)) return null
  const id = icon.slice(SERVICE_PREFIX.length)
  return SERVICES.find((s) => s.id === id) ?? null
}

export const serviceLogoUrl = (id: string) => `/images/services/${id}.svg`

/** Outline icons for the Giving group, in the app's own icon set. */
export const GIVING_ICONS = ['hand-heart', 'gift', 'coins']

/** The icon a new Subscription starts with: the matching logo, or a generic one for its group. */
export function defaultSubscriptionIcon(name: string, group: SubGroup): string {
  const svc = serviceFor(name)
  if (svc) return serviceIcon(svc.id)
  return group === 'giving' ? 'hand-heart' : 'receipt'
}
