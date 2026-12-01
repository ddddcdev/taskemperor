/**
 * Card width: one width for every column and card, set by hand (drag a
 * column's right edge, or arrow keys on it) and kept in the browser.
 * The page reads it as `--card-width`.
 */

export const DEFAULT_WIDTH = 300
export const MIN_WIDTH = 220
export const MAX_WIDTH = 720

const STORAGE_KEY = 'taskemperor-card-width'

export const clampWidth = (px: number) => Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, px)))

export function loadWidth(): number {
  try {
    const raw = Number(localStorage.getItem(STORAGE_KEY))
    if (Number.isFinite(raw) && raw > 0) return clampWidth(raw)
  } catch {
    // Storage blocked: the default.
  }
  return DEFAULT_WIDTH
}

export function saveWidth(px: number) {
  try {
    if (px === DEFAULT_WIDTH) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, String(px))
  } catch {
    // Not persisting is fine.
  }
}

export function applyWidth(px: number) {
  document.documentElement.style.setProperty('--card-width', `${px}px`)
}
