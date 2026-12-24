import { readFileSync } from 'node:fs'

const joyo = JSON.parse(readFileSync(new URL('../joyo-kanji.json', import.meta.url), 'utf8'))
const hiragana = Array.from({ length: 86 }, (_, index) => String.fromCodePoint(0x3041 + index))
const katakana = Array.from({ length: 86 }, (_, index) => String.fromCodePoint(0x30a1 + index))
const id = character => 'u' + character.codePointAt(0).toString(16)
const firestoreString = stringValue => ({ stringValue })
const ids = entries => ({ ids: { arrayValue: { values: entries.map(id).map(firestoreString) } } })

export function seedWrites(project, adminUid) {
  if (joyo.characters.length !== 2136 || new Set(joyo.characters).size !== 2136 || !joyo.characters.includes('𠮟')) {
    throw new Error('Expected 2,136 unique kanji including 𠮟')
  }
  const root = `projects/${project}/databases/(default)/documents`
  const write = (path, fields) => ({ update: { name: `${root}/${path}`, fields } })
  const writes = [
    write('master/kanji', ids(joyo.characters)),
    write('master/hiragana', ids(hiragana)),
    write('master/katakana', ids(katakana)),
  ]
  if (adminUid) writes.push({
    ...write('settings/admin', { uid: firestoreString(adminUid) }),
    updateMask: { fieldPaths: ['uid'] },
  })
  return writes
}

if (process.argv[2] === '--emulator') {
  const project = 'demo-kanji-color'
  const response = await fetch(`http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents:commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ writes: seedWrites(project, process.argv[3]) }),
  })
  if (!response.ok) throw new Error(`Could not seed the emulator (HTTP ${response.status})`)
  console.log('Firestore emulator seeded.')
}
