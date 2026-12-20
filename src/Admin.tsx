import { useEffect, useState } from 'react'
import { api, online } from './api'
import { characterId, master } from './data'
import type { ColorRow } from './data'

export default function Admin() {
  const [state, setState] = useState<'loading' | 'login' | 'ready' | 'error'>('loading')
  const [rows, setRows] = useState<ColorRow[]>([])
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
        const colors = await api.adminColors()
        if (current) {
          setRows(colors)
          setNotice('')
          setState('ready')
        }
      } catch (error) {
        if (current) {
          setRows([])
          setNotice(error instanceof Error && 'code' in error && error.code === 'permission-denied'
            ? '登録済みの管理者アカウントでログインしてください。'
            : '一覧を取得できませんでした。')
          setState('error')
        }
      }
    }
    void load()
    return () => { current = false }
  }, [attempt])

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
  const visible = master.kanji.filter(text => text.includes(query.trim()))
    .filter(text => filter === 'all' || colors.has(characterId(text)) === (filter === 'saved'))

  return <main className="admin-site">
    <a className="back" href="/">← 色選び</a>
    <section className="workspace glass admin-card">
      <h1>漢字の色一覧</h1>
      {!online ? <p>管理画面を利用するには Firebase の設定が必要です。</p>
        : state === 'loading' ? <p role="status">読み込み中…</p>
          : state === 'login' ? <button className="primary" onClick={login}>Googleでログイン</button>
            : <>
              <div className="admin-controls">
                {state === 'ready' && <b>確定済み {colors.size.toLocaleString()} 字／{master.kanji.length.toLocaleString()}字</b>}
                <button className="glass retry" onClick={() => { setState('loading'); setAttempt(attempt + 1) }}>更新</button>
                <button className="glass retry" onClick={logout}>ログアウト</button>
              </div>
              {state === 'ready' && <>
                <div className="admin-controls filters">
                  <input aria-label="漢字を検索" placeholder="漢字を検索（例：青）" value={query} onChange={event => setQuery(event.target.value)} />
                  <select aria-label="状態で絞り込む" value={filter} onChange={event => setFilter(event.target.value)}>
                    <option value="all">すべて</option><option value="saved">確定済み</option><option value="pending">未確定</option>
                  </select>
                </div>
                {visible.length ? <table><thead><tr><th>漢字</th><th>状態</th><th>色見本</th><th>カラーコード</th></tr></thead>
                  <tbody>{visible.map(text => {
                    const hex = colors.get(characterId(text))
                    return <tr key={text}><td className="admin-glyph">{text}</td><td>{hex ? '確定済み' : '未確定'}</td><td>{hex && <i className="swatch" style={{ background: hex }} />}</td><td className="code">{hex}</td></tr>
                  })}</tbody></table> : <p>該当する漢字はありません。</p>}
              </>}
            </>}
      {notice && <p role="status">{notice}</p>}
    </section>
  </main>
}
