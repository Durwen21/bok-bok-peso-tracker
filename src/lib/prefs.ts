// Per-device conveniences (calculator on/off, accounts grid or list). Never anything that must
// persist reliably: storage can be blocked or empty (private window), so every access is guarded.

const PREFIX = 'ft.'

export function readPref(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key)
  } catch {
    return null
  }
}

export function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value)
  } catch {
    /* the choice just won't be remembered */
  }
}
