import { useState } from 'react'
import { palettePosition } from './palette-position'

type Letter = { text: string; hex: string }

export function ColorPalette({ letters }: { letters: Letter[] }) {
  const [selected, setSelected] = useState<string | null>(null)
  const groups = new Map<string, { letters: Letter[]; x: number; y: number }>()
  for (const letter of letters) {
    const { x, y } = palettePosition(letter.hex)
    const key = `${Math.round(x / 9)}:${Math.round(y / 9)}`
    const group = groups.get(key)
    if (group) group.letters.push(letter)
    else groups.set(key, { letters: [letter], x, y })
  }
  const detail = selected ? groups.get(selected) : undefined

  return <>
    <div className="spectrum result-palette" role="group" aria-label="確定色の色相環">
      {[...groups].map(([key, group]) => {
        const { text, hex } = group.letters[0]
        const count = group.letters.length
        return <button key={key} type="button" className="palette-pin"
          style={{ left: `${group.x}%`, top: `${group.y}%`, background: hex }}
          aria-label={count === 1 ? `${text} ${hex}` : `${text} ほか${count - 1}字`}
          aria-pressed={selected === key}
          onClick={() => setSelected(selected === key ? null : key)}>
          <span>{text}</span>{count > 1 && <sup>{count}</sup>}
        </button>
      })}
    </div>
    {!letters.length ? <p>表示できる確定色はありません。</p> : detail ? (
      <ul className="palette-detail" aria-label="選んだ位置の文字と色">
        {detail.letters.map(({ text, hex }) => <li key={text}><i className="swatch" style={{ background: hex }} /><b>{text}</b><span>{hex}</span></li>)}
      </ul>
    ) : <p className="palette-hint">右上の数字は、近い色にまとまった文字の数です。丸をタップすると色コードを確認できます。</p>}
  </>
}
