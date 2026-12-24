import { useEffect, useState } from 'react'
import { ColorPalette } from './ColorPalette'
import { api, online } from './api'
import { characterId, firstCharacter, kindLabels, kinds, master } from './data'
import type { ColorRow, Kind } from './data'

export default function Admin({ palette = false }: { palette?: boolean }) {
  const [state, setState] = useState<'loading' | 'login' | 'ready' | 'error'>('loading')
  const [rows, setRows] = useState<ColorRow[]>([])
  const [kind, setKind] = useState<Kind>('kanji')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [notice, setNotice] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!online) return
    let current = true
    async function load() {
      try {
        if (!await api.adminState()) {
          if (current) setState('login')
          return
        }
        const colors = await api.adminColors(kind)
        if (current) {
          setRows(colors)
          setNotice('')
          setState('ready')
        }
      } catch (error) {
        if (current) {
          setRows([])
          const code = error instanceof Error && 'code' in error ? error.code : undefined
          setNotice(code === 'permission-denied' ? '登録済みの管理者アカウントでログインしてください。'
            : code === 'resource-exhausted' ? 'データベースの利用上限に達しました。時間をおいて更新してください。'
              : '一覧を取得できませんでした。')
          setState('error')
        }
      }
    }
    void load()
    return () => { current = false }
  }, [attempt, kind])

  async function login() {
    try {
      await api.adminLogin()
      setState('loading')
      setAttempt(attempt + 1)
    } catch {
      setNotice('Googleログインを完了できませんでした。')
    }
  }

  async function logout() {
    try {
      await api.adminLogout()
      setRows([])
      setNotice('')
      setState('login')
    } catch {
      setNotice('ログアウトできませんでした。')
    }
  }

  const colors = new Map(rows.map(row => [row.id, row.hex]))
  const label = kindLabels[kind]
  const visible = master[kind].filter(text => text.includes(query.trim()))
    .filter(text => filter === 'all' || colors.has(characterId(text)) === (filter === 'saved'))

  return <main className="admin-site">
    <a className="back" href="/">← 色選び</a>
    <section className="workspace glass admin-card">
      <h1>{palette ? '文字のカラーパレット' : '文字の色一覧'}</h1>
      <a className="back" href={palette ? '/admin' : '/colorpallet'}>{palette ? '一覧で見る' : '色相環で見る'}</a>
      {!online ? <p>管理画面を利用するには Firebase の設定が必要です。</p>
        : state === 'loading' ? <p role="status">読み込み中…</p>
          : state === 'login' ? <button className="primary" onClick={login}>Googleでログイン</button>
            : <>
              <div className="text-nav" role="group" aria-label="文字の種類">
                {kinds.map(value => (
                  <button key={value} aria-pressed={kind === value} onClick={() => {
                    if (kind === value) return
                    setState('loading')
                    setNotice('')
                    setQuery('')
                    setKind(value)
                  }}>{kindLabels[value]}</button>
                ))}
              </div>
              <div className="admin-controls">
                {state === 'ready' && <b>確定済み {colors.size.toLocaleString()} 字／{master[kind].length.toLocaleString()}字</b>}
                <button className="glass retry" onClick={() => { setState('loading'); setAttempt(attempt + 1) }}>更新</button>
                <button className="glass retry" onClick={logout}>ログアウト</button>
              </div>
              {state === 'ready' && <>
                <div className="admin-controls filters">
                  <input aria-label={`${label}を検索`} placeholder={`${label}を検索（例：${firstCharacter[kind]}）`} value={query} onChange={event => setQuery(event.target.value)} />
                  {!palette && <select aria-label="状態で絞り込む" value={filter} onChange={event => setFilter(event.target.value)}>
                    <option value="all">すべて</option><option value="saved">確定済み</option><option value="pending">未確定</option>
                  </select>}
                </div>
                {palette ? <ColorPalette key={kind} letters={visible.flatMap(text => {
                  const hex = colors.get(characterId(text))
                  return hex ? [{ text, hex }] : []
                })} /> : visible.length ? <table><thead><tr><th>{label}</th><th>状態</th><th>色見本</th><th>カラーコード</th></tr></thead>
                  <tbody>{visible.map(text => {
                    const hex = colors.get(characterId(text))
                    return <tr key={text}><td className="admin-glyph">{text}</td><td>{hex ? '確定済み' : '未確定'}</td><td>{hex && <i className="swatch" style={{ background: hex }} />}</td><td className="code">{hex}</td></tr>
                  })}</tbody></table> : <p>該当する{label}はありません。</p>}
              </>}
            </>}
      {notice && <p role="status">{notice}</p>}
    </section>
  </main>
}
