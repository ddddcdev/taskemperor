/**
 * Card colours. A top-level project takes the colour the config file gives
 * it (`[projects]`, by name below), else one picked by a hash of its name, so
 * a project keeps its colour from load to load. Tasks without a project stay
 * uncoloured.
 *
 * Keep the names in step with the server's list (crates/taskemperor-server/src/config.rs).
 */
export type Swatch = {
  /** Card background. */
  color: string
  /** 1px ring around the card. */
  ring: string
  /** The ring's colour, opaque: a filter swatch's edge, an ended card's frame. */
  edge: string
}

export const PALETTE = {
  gray: { color: '#2c2c2b', ring: '#fffff315', edge: '#fffff3' },
  brown: { color: '#382d26', ring: '#ffae7a22', edge: '#ffae7a' },
  orange: { color: '#3d2a1d', ring: '#ff863328', edge: '#ff8633' },
  yellow: { color: '#373325', ring: '#ffe17521', edge: '#ffe175' },
  green: { color: '#24342b', ring: '#77ffb31e', edge: '#77ffb3' },
  teal: { color: '#193439', ring: '#19dbff23', edge: '#19dbff' },
  blue: { color: '#213041', ring: '#479dff2c', edge: '#479dff' },
  purple: { color: '#36293f', ring: '#c97aff2a', edge: '#c97aff' },
  pink: { color: '#3f2631', ring: '#ff68ab2a', edge: '#ff68ab' },
  red: { color: '#412725', ring: '#ff6a5e2c', edge: '#ff6a5e' },
  // Near-black: between the board and the raised surfaces, a brown edge.
  black: { color: 'oklch(0.236 0.009 50)', ring: '#ffae7a22', edge: '#ffae7a' },
} satisfies Record<string, Swatch>

export type ColorName = keyof typeof PALETTE

/** The colours a hash picks from: the hued ones (not gray, not black). */
const HASHED: ColorName[] = [
  'brown',
  'orange',
  'yellow',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
  'red',
]

/** FNV-1a, 32 bits: small, stable, spreads short names well enough. */
function hash(text: string): number {
  let h = 0x811c9dc5
  for (const ch of text) {
    h ^= ch.codePointAt(0)!
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h
}

/** The colour a project without a set one takes. */
export const hashColor = (name: string): ColorName => HASHED[hash(name) % HASHED.length]

/** `GET /api/config`. */
export type Config = { projects: { name: string; color: string }[] }

export const EMPTY_CONFIG: Config = { projects: [] }

const isColorName = (name: string): name is ColorName => name in PALETTE

export type Coloring = {
  /** A top-level project's swatch; none for '' (no project). */
  swatchOf: (root: string) => Swatch | undefined
  /** Column order of a top-level project: set ones by the config's order, the rest after. */
  rank: (root: string) => number
}

export function coloring(config: Config): Coloring {
  const set = new Map<string, ColorName>()
  const order = new Map<string, number>()
  config.projects.forEach(({ name, color }, i) => {
    if (isColorName(color)) set.set(name, color)
    order.set(name, i)
  })
  return {
    swatchOf: (root) => (root ? PALETTE[set.get(root) ?? hashColor(root)] : undefined),
    rank: (root) => order.get(root) ?? config.projects.length,
  }
}
