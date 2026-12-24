import { commitColor } from '../src/commit-color.ts'
import assert from 'node:assert/strict'
import { initializeApp } from 'firebase/app'
import { collection, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, getFirestore, query, runTransaction, setDoc, terminate, updateDoc, where } from 'firebase/firestore'

const projectId = 'demo-kanji-color'
const sessions = []
const [emulatorHost, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':')
if (emulatorHost !== '127.0.0.1') throw new Error('Use a local Firestore emulator')
const origin = `http://${emulatorHost}:${port}`

function session(uid, provider = 'anonymous') {
  const app = initializeApp({ projectId, apiKey: 'demo-key' }, uid)
  const db = getFirestore(app)
  connectFirestoreEmulator(db, emulatorHost, Number(port), provider ? {
    mockUserToken: { sub: uid, firebase: { sign_in_provider: provider } },
  } : {})
  sessions.push(db)
  return db
}

function register(db, uid, nickname) {
  return runTransaction(db, async transaction => {
    const scoreId = crypto.randomUUID()
    transaction.set(doc(db, 'participants', uid), { nickname, scoreId, lastCharacter: null })
    transaction.set(doc(db, 'ranking', scoreId), { nickname, count: 0 })
    return doc(db, 'ranking', scoreId)
  })
}

const cleared = await fetch(`${origin}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: 'DELETE' })
assert(cleared.ok)
const { progressWrites } = await import('./progress-backfill.mjs')
const { seedWrites } = await import('./seed-firestore.mjs')
const seeded = await fetch(`${origin}/v1/projects/${projectId}/databases/(default)/documents:commit`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
  body: JSON.stringify({ writes: [...seedWrites(projectId, 'test-admin'), ...progressWrites(projectId, [], false)] }),
})
assert(seeded.ok)
const denied = { code: 'permission-denied' }
try {
  const alice = session('alice')
  const bob = session('bob')
  const admin = session('test-admin', 'google.com')
  const otherGoogle = session('other-google', 'google.com')
  const visitor = session('visitor', null)
  await assert.rejects(register(alice, 'alice', '　'), denied)
  const scoreA = await register(alice, 'alice', '同じ名前')
  const scoreB = await register(bob, 'bob', '同じ名前')
  const opA = crypto.randomUUID()
  const opB = crypto.randomUUID()
  await assert.rejects(commitColor(alice, 'alice', 'kanji', 'u9752', '#123456', opA), denied)
  await assert.rejects(commitColor(alice, 'alice', 'kanji', 'u0041', '#FFFFFF', opA), denied)
  const outcomes = await Promise.all([
    commitColor(alice, 'alice', 'kanji', 'u9752', '#FFFFFF', opA),
    commitColor(bob, 'bob', 'kanji', 'u9752', '#FF0000', opB),
  ])
  assert.equal(outcomes.filter(outcome => outcome === 'saved').length, 1)
  const [db, uid, score, operation, hex] = outcomes[0] === 'saved'
    ? [alice, 'alice', scoreA, opA, '#FFFFFF']
    : [bob, 'bob', scoreB, opB, '#FF0000']
  assert.equal(await commitColor(db, uid, 'kanji', 'u9752', hex, operation), 'saved')
  assert.equal((await getDocFromServer(scoreA)).get('count') + (await getDocFromServer(scoreB)).get('count'), 1)
  assert.equal(await commitColor(db, uid, 'hiragana', 'u3063', '#00FFFF', crypto.randomUUID()), 'saved')
  assert.equal((await getDocFromServer(score)).get('count'), 2)
  assert.equal(await commitColor(db, uid, 'kanji', 'u20b9f', '#FFFFFF', crypto.randomUUID()), 'saved')

  const progress = await getDocFromServer(doc(alice, 'progress', 'kanji-2'))
  assert.equal(progress.get('confirmed.u9752'), true)
  await assert.rejects(updateDoc(doc(alice, 'progress', 'kanji-2'), { 'confirmed.u9752': false }), denied)
  assert.equal(await commitColor(db, uid, 'katakana', 'u30a2', '#FF00FF', crypto.randomUUID()), 'saved')
  const katakana = await getDocsFromServer(query(collection(admin, 'colors'), where('kind', '==', 'katakana')))
  assert.deepEqual(katakana.docs.map(color => [color.id, color.get('hex')]), [['u30a2', '#FF00FF']])
  const record = doc(admin, 'colors', 'u9752')
  assert.equal((await getDocFromServer(record)).get('hex'), hex)
  const hiragana = await getDocsFromServer(query(collection(admin, 'colors'), where('kind', '==', 'hiragana')))
  assert.deepEqual(hiragana.docs.map(color => [color.id, color.get('hex')]), [['u3063', '#00FFFF']])
  for (const unauthorized of [alice, otherGoogle, visitor]) {
    await assert.rejects(getDocFromServer(doc(unauthorized, 'colors', 'u9752')), denied)
  }
  await assert.rejects(updateDoc(score, { count: 500 }), denied)
  await assert.rejects(setDoc(doc(bob, 'confirmed', 'u4e00'), { kind: 'kanji' }), denied)
  const ranking = (await getDocFromServer(doc(visitor, 'ranking', score.id))).data()
  assert.deepEqual(ranking, { nickname: '同じ名前', count: 4 })
  console.log('Passed: registration, color validation, concurrent submissions, retry, both scripts, supplementary kanji, ranking and admin permissions.')
} finally {
  await Promise.all(sessions.map(db => terminate(db)))
}
