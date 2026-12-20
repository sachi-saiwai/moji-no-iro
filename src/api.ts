import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInAnonymously, signInWithPopup, signOut } from 'firebase/auth'
import {
  collection, connectFirestoreEmulator, doc, documentId, getCountFromServer, getDocFromServer, getDocsFromServer, getFirestore,
  orderBy, query, runTransaction, where,
} from 'firebase/firestore'
import { commitColor } from './commit-color'
import { characterId, master } from './data'
import type { ColorRow, Entry, Kind, Round } from './data'

type Result = 'saved' | 'taken'
type Profile = { nickname: string; scoreId: string; lastCharacter: string | null }

const emulator = import.meta.env.MODE === 'emulator'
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

function nextRound(kind: Kind, confirmed: Set<string>): Round {
  const ordered = master[kind]
  const preferred = kind === 'kanji' ? '青' : 'あ'
  const text = !confirmed.has(characterId(preferred)) ? preferred : ordered.find(item => !confirmed.has(characterId(item)))
  return { character: text ? { id: characterId(text), text } : null, count: confirmed.size }
}

const confirmedIds = new Set<string>()

async function firestoreRound(kind: Kind): Promise<Round> {
  const { db } = await participantServices()
  const statuses = collection(db, 'confirmed')
  const total = await getCountFromServer(query(statuses, where('kind', '==', kind)))
  const count = total.data().count
  const preferred = kind === 'kanji' ? '青' : 'あ'
  const candidates = [preferred, ...master[kind].filter(text => text !== preferred)]
    .map(text => ({ id: characterId(text), text }))
    .filter(item => !confirmedIds.has(item.id))

  // Bound the number of reads per request as completed characters accumulate.
  for (let offset = 0; offset < candidates.length && count < master[kind].length; offset += 30) {
    const batch = candidates.slice(offset, offset + 30)
    const snapshot = await getDocsFromServer(query(statuses, where(documentId(), 'in', batch.map(item => item.id))))
    snapshot.forEach(record => confirmedIds.add(record.id))
    const character = batch.find(item => !confirmedIds.has(item.id))
    if (character) return { character, count }
  }
  return { character: null, count: master[kind].length }
}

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
  async round(kind: Kind): Promise<Round> {
    if (!online) {
      const { colors } = read()
      return nextRound(kind, new Set(master[kind].map(characterId).filter(id => id in colors)))
    }
    return firestoreRound(kind)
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
    const result = await commitColor(db, uid, kind, id, hex, operation)
    confirmedIds.add(id)
    return result
  },
  async ranking(): Promise<Entry[]> {
    if (!online) {
      const data = read()
      return data.nickname ? [{ nickname: data.nickname, count: Object.keys(data.colors).length }] : []
    }
    const { db } = await participantServices()
    const snapshot = await getDocsFromServer(query(collection(db, 'ranking'), orderBy('count', 'desc')))
    return snapshot.docs.map(record => record.data() as Entry)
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
  async adminColors(): Promise<ColorRow[]> {
    const { db } = await adminServices()
    const snapshot = await getDocsFromServer(query(collection(db, 'colors'), where('kind', '==', 'kanji')))
    return snapshot.docs.map(record => ({ id: record.id, hex: record.get('hex') as string }))
  },
}
