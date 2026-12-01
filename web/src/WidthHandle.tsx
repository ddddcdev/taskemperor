import { clampWidth, DEFAULT_WIDTH, MAX_WIDTH, MIN_WIDTH } from './width'

type Props = {
  width: number
  onChange: (px: number) => void
}

/**
 * A column's right edge, to drag for the card width (every column follows).
 * Arrow keys step it by 20px, Home resets; a double click resets too.
 */
export function WidthHandle({ width, onChange }: Props) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="card width"
      aria-valuenow={width}
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={MAX_WIDTH}
      tabIndex={0}
      title="drag to set the card width (double click: reset)"
      className="width-handle absolute top-0 -right-1.5 bottom-0 z-10 w-2 cursor-col-resize"
      onPointerDown={(e) => {
        e.preventDefault()
        dragWidth(e.clientX, width, onChange)
      }}
      onDoubleClick={() => onChange(DEFAULT_WIDTH)}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowRight' ? 20 : e.key === 'ArrowLeft' ? -20 : 0
        if (step) onChange(clampWidth(width + step))
        else if (e.key === 'Home') onChange(DEFAULT_WIDTH)
        else return
        e.preventDefault()
      }}
    />
  )
}

/**
 * Follow the pointer on the window, not on the handle: a new width lays the
 * flow board out afresh, which can replace the handle mid-drag.
 */
function dragWidth(x0: number, width0: number, onChange: (px: number) => void) {
  const body = document.body.style
  const cursor = body.cursor
  body.cursor = 'col-resize'
  document.documentElement.dataset.resizing = ''
  const move = (e: PointerEvent) => onChange(clampWidth(width0 + e.clientX - x0))
  const end = () => {
    body.cursor = cursor
    delete document.documentElement.dataset.resizing
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', end)
    window.removeEventListener('pointercancel', end)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', end)
  window.addEventListener('pointercancel', end)
}
