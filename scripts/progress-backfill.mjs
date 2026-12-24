import { progressBuckets, progressShard } from '../src/progress.ts'

export function progressWrites(project, records, ready = true) {
  const root = `projects/${project}/databases/(default)/documents/progress`
  const groups = new Map(
    ['kanji', 'hiragana', 'katakana'].flatMap(kind => Array.from(
      { length: progressBuckets },
      (_, index) => [`${kind}-${index}`, { kind: { stringValue: kind }, ready: { booleanValue: ready }, confirmed: { mapValue: { fields: {} } } }],
    )),
  )
  for (const { id, kind } of records) {
    if (!/^u[0-9a-f]{4,5}$/.test(id) || !['kanji', 'hiragana', 'katakana'].includes(kind)) throw new Error('Invalid confirmation record')
    groups.get(progressShard(kind, id)).confirmed.mapValue.fields[id] = { booleanValue: true }
  }
  return [...groups].map(([shard, fields]) => {
    const keys = Object.keys(fields.confirmed.mapValue.fields)
    return {
      update: { name: `${root}/${shard}`, fields },
      ...(ready
        ? { updateMask: { fieldPaths: ['kind', 'ready', ...keys.map(id => `confirmed.${id}`)] } }
        : { currentDocument: { exists: false } }),
    }
  })
}
