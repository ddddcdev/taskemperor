/**
 * Card colours, by the whole project path: `home.garden` and `home.kitchen`
 * are two projects with a colour each, not two shades of `home`. A path takes
 * the colour the config file gives it (`[projects]`, by name below), else one
 * picked by a hash of the path, so a project keeps its colour from load to
 * load. An unset path whose hash lands on its parent's colour, or on a
 * sibling's, takes the next hued one free among them (siblings by name, set
 * ones first), so `home.garden` never blends into `home` or `home.kitchen`
 * while there are colours enough. Tasks without a project stay uncoloured.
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
export type Config = {
  projects: { name: string; color: string }[]
  /** The board may change tasks (the server is not `--read-only`). */
  writable?: boolean
}

export const EMPTY_CONFIG: Config = { projects: [] }

const isColorName = (name: string): name is ColorName => name in PALETTE

/** `home.garden` → `home`; a top-level project → ''. */
export const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('.')))

/** `home.garden` → `home`. */
export const rootOf = (path: string) => path.split('.')[0]

export type Coloring = {
  /** A project path's swatch; none for '' (no project). */
  swatchOf: (path: string) => Swatch | undefined
  /**
   * Column order of a top-level project: set ones by the config's order (the
   * first line naming it or one of its sub-projects), the rest after.
   */
  rank: (root: string) => number
}

/**
 * `paths`: the project paths on the board (parents are added). Their
 * siblings are kept apart; a path not given still gets a colour, kept apart
 * from its parent only.
 */
export function coloring(config: Config, paths: Iterable<string> = []): Coloring {
  const set = new Map<string, ColorName>()
  const order = new Map<string, number>()
  config.projects.forEach(({ name, color }, i) => {
    if (isColorName(color)) set.set(name, color)
    const root = rootOf(name)
    if (!order.has(root)) order.set(root, i)
  })

  // Siblings by parent ('' for the top level), so a path can avoid their colours.
  const children = new Map<string, Set<string>>()
  for (const path of paths) {
    if (!path) continue
    for (let p = path; p; p = parentOf(p)) {
      const parent = parentOf(p)
      const kids = children.get(parent) ?? new Set()
      kids.add(p)
      children.set(parent, kids)
    }
  }

  const cache = new Map<string, ColorName>()
  // The colours a parent's children take, set ones first, then by name.
  const assign = (parent: string) => {
    const taken = new Set<ColorName>()
    if (parent) taken.add(colorOf(parent))
    const kids = [...(children.get(parent) ?? [])].sort()
    for (const kid of kids) {
      const c = set.get(kid)
      if (c) {
        cache.set(kid, c)
        taken.add(c)
      }
    }
    for (const kid of kids) {
      if (set.has(kid)) continue
      const c = freeFrom(hashColor(kid), taken)
      cache.set(kid, c)
      taken.add(c)
    }
  }
  const colorOf = (path: string): ColorName => {
    let known = cache.get(path) ?? set.get(path)
    if (known) return known
    const parent = parentOf(path)
    if (children.get(parent)?.has(path)) {
      assign(parent)
      known = cache.get(path)
      if (known) return known
    }
    const c = freeFrom(hashColor(path), new Set(parent ? [colorOf(parent)] : []))
    cache.set(path, c)
    return c
  }
  return {
    swatchOf: (path) => (path ? PALETTE[colorOf(path)] : undefined),
    rank: (root) => order.get(root) ?? config.projects.length,
  }
}

/** `start`, else the next hued colour not taken; `start` when all are. */
function freeFrom(start: ColorName, taken: Set<ColorName>): ColorName {
  const at = HASHED.indexOf(start)
  for (let i = 0; i < HASHED.length; i++) {
    const c = HASHED[(at + i) % HASHED.length]
    if (!taken.has(c)) return c
  }
  return start
}
