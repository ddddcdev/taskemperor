import { PRESETS, type NumericParam, type Theme } from './theme'

type Props = { theme: Theme; onChange: (t: Theme) => void }

const PARAMS: { key: NumericParam; label: string; min: number; max: number; step: number }[] = [
  { key: 'hue', label: 'bg hue', min: 0, max: 360, step: 1 },
  { key: 'accentHue', label: 'accent hue', min: 0, max: 360, step: 0.01 },
  { key: 'strength', label: 'strength', min: 0, max: 1, step: 0.01 },
  { key: 'chroma', label: 'chroma', min: 0, max: 2, step: 0.01 },
]

export function ThemePanel({ theme, onChange }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line bg-bg-darker px-4 py-2 font-mono text-[11px] text-muted-fg">
      <div className="flex gap-1">
        {Object.entries(PRESETS).map(([name, preset]) => (
          <button
            key={name}
            type="button"
            className="btn px-2 py-0.5"
            onClick={() => onChange(preset)}
          >
            {name}
          </button>
        ))}
      </div>
      {PARAMS.map((p) => (
        <label key={p.key} className="flex items-center gap-2">
          {p.label}
          <input
            type="range"
            min={p.min}
            max={p.max}
            step={p.step}
            value={theme[p.key]}
            onChange={(e) => onChange({ ...theme, [p.key]: Number(e.target.value) })}
            className="w-24 accent-[var(--primary)]"
          />
          <span className="w-12 text-fg">{theme[p.key]}</span>
        </label>
      ))}
    </div>
  )
}
