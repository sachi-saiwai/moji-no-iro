import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { api, online } from './api'
import type { RankingCursor, RankingRow } from './api'
import { kindLabels, kinds, master, source } from './data'
import type { Kind, Round } from './data'
import { Wheel } from './Wheel'
import type { Pick } from './Wheel'
import Admin from './Admin'
import defaultLogo from './assets/wordmark.png'
import './App.css'

function Wordmark() {
  const svg = Object.values(import.meta.glob<string>('./assets/logo.svg', { eager: true, query: '?url', import: 'default' }))[0]
  return <h1 className="wordmark">
    <img src={svg || defaultLogo} alt="文字の色を知りたいっ！" width="4971" height="1091" />
  </h1>
}

function Credits() {
  return <footer className="footer">
    <details>
      <summary>出典</summary>
      <p>常用漢字データは<a href={source.original}>文化庁「常用漢字表」</a>をもとにした <a href={source.file}>vaiorabbit / everyday_use_kanji</a>（<a href={source.licenseUrl}>CC BY 4.0</a>）を使用しています。元のCSVから番号を除き、JSON形式に変換しました。 <a href={source.sourceLicense}>配布元のライセンス</a></p>
    </details>
  </footer>
}

function Ranking() {
  const [rows, setRows] = useState<RankingRow[] | null>(null)
  const [cursor, setCursor] = useState<RankingCursor | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState(false)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    api.ranking().then(result => {
      if (current) {
        setRows(result.rows)
        setCursor(result.cursor)
      }
    }).catch(() => { if (current) setError(true) })
    return () => { current = false }
  }, [attempt])
  async function loadMore() {
    if (!cursor || loadingMore) return
    setLoadingMore(true)
    setMoreError(false)
    try {
      const result = await api.ranking(cursor)
      setRows(previous => {
        const known = new Set(previous?.map(row => row.id))
        return [...(previous ?? []), ...result.rows.filter(row => !known.has(row.id))]
      })
      setCursor(result.cursor)
    } catch {
      setMoreError(true)
    } finally {
      setLoadingMore(false)
    }
  }
  const ranks = new Map<number, number>()
  rows?.forEach((row, index) => {
    if (!ranks.has(row.count)) ranks.set(row.count, index + 1)
  })
  return <section className="ranking" aria-labelledby="ranking-title">
    <h2 id="ranking-title">ランキング</h2>
    {error ? <button className="glass retry" onClick={() => { setError(false); setAttempt(attempt + 1) }}>ランキングを再読み込み</button>
      : rows === null ? <p role="status">読み込み中…</p>
        : rows.length ? <table><thead><tr><th>順位</th><th>ニックネーム</th><th>文字数</th></tr></thead><tbody>
          {rows.map(row => (
            <tr key={row.id}><td>{ranks.get(row.count)}</td><td>{row.nickname}</td><td>{row.count} 字</td></tr>
          ))}
        </tbody></table> : <p>まだ参加者はいません。</p>}
    {cursor && <button className="glass retry ranking-more" disabled={loadingMore} onClick={loadMore}>
      {loadingMore ? '読み込み中…' : moreError ? 'もう一度読み込む' : 'もっと見る'}
    </button>}
  </section>
}

const guideKey = 'kanji-color:first-guide-pending'

function ColorGuide({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const card = dialog.current
    if (card && !card.open) card.showModal()
  }, [])

  return <dialog className="color-guide" ref={dialog} aria-labelledby="color-guide-title" onClose={onClose}>
    <h2 id="color-guide-title">色の選び方</h2>
    <ol>
      <li>表示された文字を見て、思い浮かんだ色をカラーホイールから探します。</li>
      <li>円の中で指を動かすと、文字の色が変わります。好きな色になったら、<strong>円の中で指を離すと確定</strong>します。色を直接タップしても確定できます。</li>
    </ol>
    <form method="dialog">
      <button className="primary">色を選ぶ</button>
    </form>
  </dialog>
}

function Participant() {
  const [nickname, setNickname] = useState<string | null>(null)
  const [showGuide, setShowGuide] = useState(() => localStorage.getItem(guideKey) === '1')
  const [draft, setDraft] = useState('')
  const [kind, setKind] = useState<Kind>('kanji')
  const [page, setPage] = useState<'color' | 'ranking'>('color')
  const [round, setRound] = useState<Round | null>(null)
  const [candidate, setCandidate] = useState<Pick | null>(null)
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState<{ pick: Pick; operation: string } | null>(null)
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [skipped, setSkipped] = useState<string[]>([])
  const [moving, setMoving] = useState(false)
  const saving = useRef(false)
  const requestRound = useEffectEvent(() => api.round(kind, { skip: kind === 'kanji' ? skipped : [] }))

  useEffect(() => {
    let current = true
    api.profile().then(name => { if (current) setNickname(name) })
      .catch(() => { if (current) setFailed(true) })
    return () => { current = false }
  }, [attempt])

  useEffect(() => {
    if (!nickname || page !== 'color') return
    let current = true
    requestRound().then(result => { if (current) setRound(result) })
      .catch(() => { if (current) setFailed(true) })
    return () => { current = false }
  }, [nickname, kind, page, attempt])

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving.current || !draft.trim()) return
    saving.current = true
    setBusy(true)
    setNotice('')
    try {
      const name = await api.register(draft.trim())
      localStorage.setItem(guideKey, '1')
      setShowGuide(true)
      setNickname(name)
    } catch {
      setNotice('名前を保存できませんでした。もう一度お試しください。')
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  async function save(pick: Pick, operation: string = crypto.randomUUID()) {
    if (saving.current || !round?.character) return
    saving.current = true
    const character = round.character
    setCandidate(pick)
    setBusy(true)
    setNotice('')
    try {
      const result = await api.save(kind, character.id, pick.hex, operation)
      setRetry(null)
      setCandidate(null)
      setRound(null)
      setNotice(result === 'saved' ? `『${character.text}』の色を記録しました` : 'この文字の色は先に決まりました')
      try {
        setRound(await api.round(kind, { skip: kind === 'kanji' ? skipped : [] }))
      } catch {
        setFailed(true)
      }
    } catch {
      setRetry({ pick, operation })
      setNotice('色を保存できませんでした。')
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  async function navigateKanji(back: boolean) {
    if (saving.current || retry || kind !== 'kanji') return
    const current = round?.character
    if (back ? !skipped.length : !current) return
    saving.current = true
    setMoving(true)
    setNotice('')
    try {
      const history = back ? skipped : [...skipped, current!.id]
      const result = await api.round('kanji', back ? { only: [...history].reverse() } : { skip: history })
      if (result.character) {
        setSkipped(back ? history.slice(0, history.indexOf(result.character.id)) : history)
        setRound(result)
        setCandidate(null)
      } else {
        if (back) {
          setSkipped([])
          if (!current) setRound(result)
        }
        setNotice(back ? '戻れる未確定の漢字はありません。' : 'これ以上スキップできません。')
      }
    } catch {
      setNotice('漢字を読み込めませんでした。もう一度お試しください。')
    } finally {
      saving.current = false
      setMoving(false)
    }
  }

  function changeKind(value: Kind) {
    if (value === kind || saving.current || retry) return
    setKind(value)
    setRound(null)
    setNotice('')
    setCandidate(null)
    setFailed(false)
  }

  function changePage(value: 'color' | 'ranking') {
    if (value === page || saving.current || retry) return
    setPage(value)
    setRound(null)
    setCandidate(null)
    setNotice('')
    setFailed(false)
  }

  return <main className="site">
    <Wordmark />
    <div className="workspace participant">
      {nickname === '' ? <section className="welcome" aria-labelledby="nickname-label">
        <div className="welcome-art" aria-hidden="true"><div className="spectrum" /></div>
        <form onSubmit={register}>
          <label id="nickname-label" htmlFor="nickname">ニックネーム</label>
          <input id="nickname" value={draft} onChange={event => setDraft(event.target.value)} placeholder="ニックネームを入力" required maxLength={48} aria-describedby="nickname-help" />
          <p id="nickname-help">ニックネームはランキングに表示されます。</p>
          <button className="primary" disabled={!draft.trim() || busy}>{busy ? '保存中…' : 'はじめる'} <span aria-hidden="true">→</span></button>
        </form>
        {notice && <p className="feedback" role="status">{notice}</p>}
      </section> : nickname === null ? <section className="empty">
        {failed ? <button className="glass retry" onClick={() => { setFailed(false); setAttempt(attempt + 1) }}>もう一度読み込む</button> : <p role="status">読み込み中…</p>}
      </section> : <>
        <div className="tab-panel" key={page}>
          {page === 'color' ? <>
            <div className="text-nav" role="group" aria-label="文字の種類">
              {kinds.map(value => <button key={value} aria-pressed={kind === value} disabled={busy || moving || Boolean(retry)} onClick={() => changeKind(value)}>{kindLabels[value]}</button>)}
            </div>
            {round?.character ? <section className="picker" aria-label="色選び">
              {showGuide && <ColorGuide onClose={() => {
                localStorage.removeItem(guideKey)
                setShowGuide(false)
              }} />}
              <div className="character-nav">
                {kind === 'kanji' && <button className="character-nav-button" disabled={!skipped.length || busy || moving || Boolean(retry)} onClick={() => navigateKanji(true)}>戻る</button>}
                <div className="character-card">
                  <span className="character" key={round.character.id} style={{ color: candidate?.hex }}>{round.character.text}</span>
                </div>
                {kind === 'kanji' && <button className="character-nav-button" disabled={busy || moving || Boolean(retry)} onClick={() => navigateKanji(false)}>スキップ</button>}
              </div>
              <div className="wheel-frame">
                <Wheel key={round.character.id} value={candidate} locked={busy || moving || Boolean(retry)} onPreview={setCandidate} onSave={save} />
              </div>
              <p className="wheel-caption">{candidate ? <><i style={{ background: candidate.hex }} />{candidate.hex}</> : '円の中をタップして色を確定'}</p>
            </section> : <section className="empty" aria-live="polite">
              {failed ? <button className="glass retry" onClick={() => { setFailed(false); setAttempt(attempt + 1) }}>文字をもう一度読み込む</button>
                : round && kind === 'kanji' && skipped.length ? <><h2>スキップした漢字が残っています</h2><button className="primary" disabled={moving || busy} onClick={() => navigateKanji(true)}>戻る</button></>
                  : round ? <><h2>すべての色が決まりました！</h2><div className="text-nav">{kinds.filter(value => value !== kind).map(value => <button key={value} onClick={() => changeKind(value)}>{kindLabels[value]}へ</button>)}</div></> : <p>次の文字を読み込み中…</p>}
            </section>}
            <div className="feedback" role="status">{busy ? '色を記録中…' : notice}{retry && <button className="glass retry" disabled={busy} onClick={() => save(retry.pick, retry.operation)}>再試行</button>}</div>
          </> : <Ranking />}
        </div>
        <nav className="text-nav bottom-nav" aria-label="画面切り替え">
          <button aria-pressed={page === 'color'} disabled={busy || moving || Boolean(retry)} onClick={() => changePage('color')}>色選び</button>
          <button aria-pressed={page === 'ranking'} disabled={busy || moving || Boolean(retry)} onClick={() => changePage('ranking')}>ランキング</button>
        </nav>
      </>}
    </div>
    <div className="site-meta">
      <span>{online && round && page === 'color' ? `${round.count.toLocaleString()} / ${master[kind].length.toLocaleString()} 字 確定` : ''}</span>
      <Credits />
    </div>
  </main>
}

export default function App() {
  if (location.pathname.replace(/\/$/, '') === '/colorpallet') return <Admin palette />
  return /^\/admin\/?$/.test(location.pathname) ? <Admin /> : <Participant />
}
