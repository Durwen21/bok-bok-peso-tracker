// Builds public/images/services/<id>.svg for the Subscription logo picker (ADR-0007).
//
//   npm i --no-save simple-icons @lobehub/icons-static-svg
//   node scripts/vendor-service-logos.mjs
//
// Sources: Simple Icons (CC0) for most brands, drawn in the brand colour; @lobehub/icons-static-svg (MIT) for the
// AI brands Simple Icons no longer carries (OpenAI, Codex, Claude, Gemini...). The files are committed, so the app
// needs neither package at runtime. Brand names and marks belong to their owners; they are used only to label the
// owner's own subscriptions. Keep this list in step with src/lib/services.ts.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const si = require('simple-icons')
const lobeDir = join(require.resolve('@lobehub/icons-static-svg/package.json'), '..', 'icons')
const OUT = 'public/images/services'
mkdirSync(OUT, { recursive: true })

// id -> where its mark comes from. 'si:<key>' = Simple Icons, 'lobe:<file>' = Lobe Icons.
const SOURCES = {
  netflix: 'si:siNetflix', youtube: 'si:siYoutube', hbomax: 'si:siHbomax', appletv: 'si:siAppletv', crunchyroll: 'si:siCrunchyroll',
  spotify: 'si:siSpotify', applemusic: 'si:siApplemusic', youtubemusic: 'si:siYoutubemusic', deezer: 'si:siDeezer', soundcloud: 'si:siSoundcloud',
  icloud: 'si:siIcloud', googledrive: 'si:siGoogledrive', dropbox: 'si:siDropbox',
  claude: 'lobe:claude-color', codex: 'lobe:codex-color', openai: 'lobe:openai', gemini: 'lobe:gemini-color', copilot: 'lobe:copilot-color',
  cursor: 'lobe:cursor', perplexity: 'si:siPerplexity', midjourney: 'lobe:midjourney',
  github: 'si:siGithub', vercel: 'si:siVercel', supabase: 'si:siSupabase', figma: 'si:siFigma', notion: 'si:siNotion',
  adobe: 'lobe:adobe-color', microsoft: 'lobe:microsoft-color',
  playstation: 'si:siPlaystation', steam: 'si:siSteam', discord: 'si:siDiscord', twitch: 'si:siTwitch',
  grammarly: 'si:siGrammarly', '1password': 'si:si1password', nordvpn: 'si:siNordvpn', expressvpn: 'si:siExpressvpn',
  duolingo: 'si:siDuolingo', todoist: 'si:siTodoist', evernote: 'si:siEvernote', zoom: 'si:siZoom', patreon: 'si:siPatreon', substack: 'si:siSubstack',
}

let made = 0
const missing = []
for (const [id, src] of Object.entries(SOURCES)) {
  const [kind, key] = src.split(':')
  const out = join(OUT, `${id}.svg`)
  if (kind === 'si') {
    const icon = si[key]
    if (!icon) { missing.push(id); continue }
    writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" role="img"><title>${icon.title}</title><path fill="#${icon.hex}" d="${icon.path}"/></svg>\n`)
  } else {
    const file = join(lobeDir, `${key}.svg`)
    if (!existsSync(file)) { missing.push(id); continue }
    // mono marks use currentColor; pin them to near-black so they read on the white tile in either theme
    writeFileSync(out, readFileSync(file, 'utf8').replaceAll('currentColor', '#111111'))
  }
  made++
}
console.log(`wrote ${made} logos to ${OUT}${missing.length ? `; missing: ${missing.join(', ')}` : ''}`)
