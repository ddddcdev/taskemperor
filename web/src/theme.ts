/**
 * Theme parameters: four numbers drive every colour token in index.css.
 * The `color` panel sets them; the choice is kept in the browser.
 */
export type Theme = {
  /** Background hue, OKLCH 0-360. 195 = teal (#004040). */
  hue: number
  /** Accent hue, OKLCH 0-360. 15.59 = #ff4466. */
  accentHue: number
  /** 0-1: how far the text white is mixed toward the vivid accent. */
  strength: number
  /** 0-2: multiplier on the background chroma (0 = grey). */
  chroma: number
  /**
   * 'flat': board, surfaces and text take fixed dark neutrals (index.css)
   * instead of the ones derived from hue and chroma.
   */
  neutral: 'derived' | 'flat'
}

/** The parameters the panel shows as sliders. */
export type NumericParam = 'hue' | 'accentHue' | 'strength' | 'chroma'

export const PRESETS: Record<string, Theme> = {
  // Default: a flat dark board, a coral accent.
  dark: { hue: 195, accentHue: 15.59, strength: 0.9, chroma: 0, neutral: 'flat' },
  teal: { hue: 195, accentHue: 15.59, strength: 0.9, chroma: 1, neutral: 'derived' },
  lime: { hue: 195, accentHue: 127, strength: 0.9, chroma: 1, neutral: 'derived' },
  grey: { hue: 195, accentHue: 15.59, strength: 0.6, chroma: 0, neutral: 'derived' },
}

export const DEFAULT_THEME = PRESETS.dark

// Bumped when the shape changes; older saved themes are dropped.
const STORAGE_KEY = 'taskemperor-theme-v3'

export function applyTheme(t: Theme) {
  const s = document.documentElement.style
  s.setProperty('--tw-hue', String(t.hue))
  s.setProperty('--tw-accent-hue', String(t.accentHue))
  s.setProperty('--tw-accent-strength', String(t.strength))
  s.setProperty('--tw-chroma', String(t.chroma))
  document.documentElement.dataset.neutral = t.neutral
}

export function loadTheme(): Theme {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...DEFAULT_THEME, ...(JSON.parse(raw) as Partial<Theme>) }
  } catch {
    // Storage blocked or bad JSON: fall back to the default.
  }
  return DEFAULT_THEME
}

export function saveTheme(t: Theme) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(t))
  } catch {
    // Not persisting is fine.
  }
}
