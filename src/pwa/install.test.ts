import { describe, expect, it } from 'vitest'
import { dismissedRecently, installMode, isIos } from './install'

describe('installMode', () => {
  it('prefers installed, then the browser prompt, then iOS steps', () => {
    expect(installMode({ standalone: true, hasPrompt: true, ios: true })).toBe('installed')
    expect(installMode({ standalone: false, hasPrompt: true, ios: false })).toBe('prompt')
    expect(installMode({ standalone: false, hasPrompt: false, ios: true })).toBe('ios')
    expect(installMode({ standalone: false, hasPrompt: false, ios: false })).toBe('unavailable')
  })
})

describe('isIos', () => {
  it('detects iPhone and iPadOS-as-Mac, not desktop Mac', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 5)).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 0)).toBe(false)
    expect(isIos('Mozilla/5.0 (Linux; Android 14)')).toBe(false)
  })
})

describe('dismissedRecently', () => {
  const now = Date.UTC(2026, 10, 16)
  it('hides the banner for 14 days only', () => {
    expect(dismissedRecently(String(now - 86_400_000), now)).toBe(true)
    expect(dismissedRecently(String(now - 15 * 86_400_000), now)).toBe(false)
    expect(dismissedRecently(null, now)).toBe(false)
    expect(dismissedRecently('junk', now)).toBe(false)
  })
})
