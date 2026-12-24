import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInAnonymously, signInWithPopup, signOut } from 'firebase/auth'
import {
  collection, connectFirestoreEmulator, doc, documentId, getCountFromServer, getDocFromServer, getDocsFromServer, getFirestore,
  limit, orderBy, query, runTransaction, startAfter, where,
} from 'firebase/firestore'
import type { QueryDocumentSnapshot } from 'firebase/firestore'
import { progressBuckets } from './progress'
import { commitColor } from './commit-color'
import { characterId, firstCharacter, master } from './data'
import type { ColorRow, Entry, Kind, Round } from './data'

type Result = 'saved' | 'taken'
type Profile = { nickname: string; scoreId: string; lastCharacter: string | null }

const emulator = import.meta.env.MODE === 'emulator'
const useProgressIndex = emulator || import.meta.env.VITE_FIREBASE_PROGRESS_INDEX === 'true'
const config = emulator ? {
  apiKey: 'demo-key',
  projectId: 'demo-kanji-color',
} : {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}
export const online = Boolean(config.projectId)

function initializeServices(admin: boolean) {
  const app = initializeApp(config, admin ? 'admin' : 'participant')
  const auth = getAuth(app)
  const db = getFirestore(app)
  if (emulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
  }
  return { auth, db }
}

let participant: ReturnType<typeof initializeServices> | undefined
let administrator: ReturnType<typeof initializeServices> | undefined
let signingIn: ReturnType<typeof signInAnonymously> | undefined

async function participantServices() {
  const { auth, db } = participant ??= initializeServices(false)
  await auth.authStateReady()
  if (!auth.currentUser) {
    signingIn ??= signInAnonymously(auth).finally(() => { signingIn = undefined })
    await signingIn
  }
  return { db, uid: auth.currentUser!.uid }
}

async function adminServices() {
  const services = administrator ??= initializeServices(true)
  await services.auth.authStateReady()
  return services
}

const demoKey = 'kanji-color:demo-v1'
type Demo = { nickname: string; colors: Record<string, string> }
const read = (): Demo => JSON.parse(localStorage.getItem(demoKey) || '{"nickname":"","colors":{}}')
function change<T>(update: (data: Demo) => T): Promise<T> {
  return navigator.locks.request(demoKey, () => {
    const data = read()
    const result = update(data)
    localStorage.setItem(demoKey, JSON.stringify(data))
    return result
  })
}

type RoundOptions = { skip?: readonly string[]; only?: readonly string[] }

function roundCandidates(kind: Kind, { skip = [], only }: RoundOptions) {
  const preferred = firstCharacter[kind]
  const skipped = new Set(skip)
  const ordered = [preferred, ...master[kind].filter(text => text !== preferred)]
    .map(text => ({ id: characterId(text), text }))
  if (!only) return ordered.filter(item => !skipped.has(item.id))
  const byId = new Map(ordered.map(item => [item.id, item]))
  return only.flatMap(id => {
    const item = byId.get(id)
    return item && !skipped.has(id) ? [item] : []
  })
}

const progressRefreshMs = 60_000
const progressReads = new Map<Kind, Promise<{ ready: boolean; count: number; expires: number }>>()

function knownConfirmations(kind: Kind) {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(confirmationKey(kind)) ?? '[]')
    return new Set<string>(Array.isArray(saved) ? saved.filter(id => typeof id === 'string') : [])
  } catch {
    return new Set<string>()
  }
}

function confirmationKey(kind: Kind) {
  return `kanji-color:confirmed-v1:${config.projectId}:${kind}`
}

function rememberConfirmations(kind: Kind, ids: Set<string>) {
  try {
    const combined = new Set([...knownConfirmations(kind), ...ids])
    localStorage.setItem(confirmationKey(kind), JSON.stringify([...combined]))
  } catch {
    // Storage is optional. The next server lookup still works.
  }
}

async function readProgress(db: Awaited<ReturnType<typeof participantServices>>['db'], kind: Kind) {
  const previousPromise = progressReads.get(kind)
  const previous = await previousPromise
  if (previous && previous.expires > Date.now()) return previous
  const inFlight = progressReads.get(kind)
  const read = async () => {
    const snapshots = useProgressIndex ? await Promise.all(Array.from({ length: progressBuckets }, (_, index) =>
      getDocFromServer(doc(db, 'progress', `${kind}-${index}`)),
    )) : []
    const ids = new Set(snapshots.flatMap(snapshot => Object.keys(snapshot.get('confirmed') ?? {})))
    rememberConfirmations(kind, ids)
    const ready = useProgressIndex && snapshots.every(snapshot => snapshot.get('ready') === true)
    const count = ready ? ids.size : (await getCountFromServer(
      query(collection(db, 'confirmed'), where('kind', '==', kind)),
    )).data().count
    return { ready, count, expires: Date.now() + progressRefreshMs }
  }
  const pending = inFlight && inFlight !== previousPromise ? inFlight : read()
  progressReads.set(kind, pending)
  try { return await pending } catch (error) {
    if (progressReads.get(kind) === pending) progressReads.delete(kind)
    throw error
  }
}

async function firestoreRound(kind: Kind, options: RoundOptions): Promise<Round> {
  const { db } = await participantServices()
  const progress = await readProgress(db, kind)
  const confirmed = knownConfirmations(kind)
  const candidates = roundCandidates(kind, options).filter(item => !confirmed.has(item.id))
  const total = master[kind].length
  const statuses = collection(db, 'confirmed')
  const batchSize = progress.ready ? 1 : 30
  for (let offset = 0; offset < candidates.length && progress.count < total; offset += batchSize) {
    const batch = candidates.slice(offset, offset + batchSize)
    if (progress.ready) {
      const snapshot = await getDocFromServer(doc(statuses, batch[0].id))
      if (snapshot.exists()) confirmed.add(snapshot.id)
    } else {
      const snapshot = await getDocsFromServer(query(statuses, where(documentId(), 'in', batch.map(item => item.id))))
      snapshot.forEach(record => confirmed.add(record.id))
    }
    const character = batch.find(item => !confirmed.has(item.id))
    if (character) {
      rememberConfirmations(kind, confirmed)
      return { character, count: Math.max(progress.count, confirmed.size) }
    }
  }
  rememberConfirmations(kind, confirmed)
  return { character: null, count: Math.max(progress.count, confirmed.size) }
}

export type RankingCursor = QueryDocumentSnapshot
export type RankingRow = Entry & { id: string }
type RankingPage = { rows: RankingRow[]; cursor: RankingCursor | null }
const rankingPageSize = 10

export const api = {
  async profile() {
    if (!online) return read().nickname
    const { db, uid } = await participantServices()
    const snapshot = await getDocFromServer(doc(db, 'participants', uid))
    return (snapshot.data() as Profile | undefined)?.nickname ?? ''
  },
  async register(nickname: string) {
    if (!online) return change(data => data.nickname ||= nickname)
    const { db, uid } = await participantServices()
    const profile = doc(db, 'participants', uid)
    const scoreId = crypto.randomUUID()
    return runTransaction(db, async transaction => {
      const existing = (await transaction.get(profile)).data() as Profile | undefined
      if (existing) return existing.nickname
      transaction.set(profile, { nickname, scoreId, lastCharacter: null } satisfies Profile)
      transaction.set(doc(db, 'ranking', scoreId), { nickname, count: 0 } satisfies Entry)
      return nickname
    })
  },
  async round(kind: Kind, options: RoundOptions = {}): Promise<Round> {
    if (!online) {
      const { colors } = read()
      return {
        character: roundCandidates(kind, options).find(item => !(item.id in colors)) ?? null,
        count: master[kind].filter(text => characterId(text) in colors).length,
      }
    }
    return firestoreRound(kind, options)
  },
  async save(kind: Kind, id: string, hex: string, operation: string): Promise<Result> {
    if (!online) {
      return change(data => {
        if (data.colors[id]) return data.colors[id] === hex ? 'saved' : 'taken'
        data.colors[id] = hex
        return 'saved'
      })
    }
    const { db, uid } = await participantServices()
    const result = await commitColor(db, uid, kind, id, hex, operation, useProgressIndex)
    rememberConfirmations(kind, new Set([id]))
    return result
  },
  async ranking(after: RankingCursor | null = null): Promise<RankingPage> {
    if (!online) {
      const data = read()
      const rows = data.nickname ? [{ id: 'demo', nickname: data.nickname, count: Object.keys(data.colors).length }] : []
      return { rows, cursor: null }
    }
    const { db } = await participantServices()
    const snapshot = await getDocsFromServer(query(collection(db, 'ranking'), orderBy('count', 'desc'),
      ...(after ? [startAfter(after)] : []), limit(rankingPageSize)))
    return {
      rows: snapshot.docs.map(record => ({ ...record.data() as Entry, id: record.id })),
      cursor: snapshot.size === rankingPageSize ? snapshot.docs[snapshot.size - 1] : null,
    }
  },
  async adminState() {
    const { auth } = await adminServices()
    return Boolean(auth.currentUser)
  },
  async adminLogin() {
    const { auth } = await adminServices()
    await signInWithPopup(auth, new GoogleAuthProvider())
  },
  async adminLogout() {
    const { auth } = await adminServices()
    await signOut(auth)
  },
  async adminColors(kind: Kind): Promise<ColorRow[]> {
    const { db } = await adminServices()
    const snapshot = await getDocsFromServer(query(collection(db, 'colors'), where('kind', '==', kind)))
    return snapshot.docs.map(record => ({ id: record.id, hex: record.get('hex') as string }))
  },
}
