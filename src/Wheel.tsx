import { useRef } from 'react'
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react'

export type Pick = { x: number; y: number; hex: string }

function pick(x: number, y: number): Pick {
  const angle = (Math.atan2(-x, -y) * 180 / Math.PI + 360) % 360
  const saturation = Math.min(1, Math.hypot(x, y))
  const channels = [5, 3, 1].map(offset => {
    const sector = (offset + angle / 60) % 6
    const value = 1 - saturation * Math.max(0, Math.min(sector, 4 - sector, 1))
    return Math.round(255 * value).toString(16).padStart(2, '0')
  })
  return { x, y, hex: '#' + channels.join('').toUpperCase() }
}

export function Wheel({ value, locked, onPreview, onSave }: {
  value: Pick | null
  locked: boolean
  onPreview: (value: Pick | null) => void
  onSave: (value: Pick) => void
}) {
  const pointer = useRef<number | null>(null)
  const mouseRelease = useRef<Pick | null>(null)
  function candidate(event: MouseEvent<HTMLButtonElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = 2 * (event.clientX - bounds.left) / bounds.width - 1
    const y = 2 * (event.clientY - bounds.top) / bounds.height - 1
    return Math.hypot(x, y) <= 1 ? pick(x, y) : null
  }
  function release(event: PointerEvent<HTMLButtonElement>) {
    if (pointer.current !== event.pointerId) return
    pointer.current = null
    if (locked) return
    const next = candidate(event)
    onPreview(next)
    if (event.pointerType === 'mouse') mouseRelease.current = next
    else if (next) onSave(next)
  }
  function keyboard(event: KeyboardEvent<HTMLButtonElement>) {
    const offset = { ArrowLeft: [-.06, 0], ArrowRight: [.06, 0], ArrowUp: [0, -.06], ArrowDown: [0, .06] }[event.key]
    if (!offset || locked) return
    event.preventDefault()
    const x = (value?.x ?? 0) + offset[0]
    const y = (value?.y ?? 0) + offset[1]
    const scale = Math.max(1, Math.hypot(x, y))
    onPreview(pick(x / scale, y / scale))
  }
  return (
    <button className="spectrum" type="button" aria-label="カラーホイール。矢印キーで選び、Enterで確定"
      aria-disabled={locked}
      onKeyDown={keyboard}
      onClick={event => {
        const next = event.detail === 0 ? value ?? pick(0, 0) : mouseRelease.current
        mouseRelease.current = null
        if (!locked && next) onSave(next)
      }}
      onPointerDown={event => {
        if (locked || event.button !== 0 || pointer.current !== null) return
        mouseRelease.current = null
        const next = candidate(event)
        if (!next) return
        pointer.current = event.pointerId
        event.currentTarget.setPointerCapture(event.pointerId)
        onPreview(next)
      }}
      onPointerMove={event => {
        if (locked || (pointer.current !== null && pointer.current !== event.pointerId)) return
        if (pointer.current === event.pointerId || event.pointerType === 'mouse') onPreview(candidate(event))
      }}
      onPointerLeave={() => { if (!locked && pointer.current === null) onPreview(null) }}
      onPointerUp={release}
      onPointerCancel={event => {
        if (pointer.current !== event.pointerId) return
        pointer.current = null
        if (!locked) onPreview(null)
      }}
      onLostPointerCapture={event => {
        if (pointer.current !== event.pointerId) return
        pointer.current = null
        if (!locked) onPreview(null)
      }}>
      {value && <span className="marker" style={{ left: `${(value.x + 1) * 50}%`, top: `${(value.y + 1) * 50}%`, background: value.hex }} />}
    </button>
  )
}
