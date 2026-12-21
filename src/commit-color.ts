import { FirebaseError } from 'firebase/app'
import { doc, getDocFromServer, increment, runTransaction, serverTimestamp } from 'firebase/firestore'
import type { Firestore } from 'firebase/firestore'
import type { Kind } from './data'
import { progressShard } from './progress.ts'

type Result = 'saved' | 'taken'

export async function commitColor(
  db: Firestore, uid: string, kind: Kind, id: string, hex: string, operation: string, writeProgress = true,
): Promise<Result> {
  const profile = doc(db, 'participants', uid)
  const receipt = doc(profile, 'receipts', id)
  const status = doc(db, 'confirmed', id)
  try {
    return await runTransaction<Result>(db, async transaction => {
      const claimed = await transaction.get(status)
      if (claimed.exists()) return (await transaction.get(receipt)).get('operation') === operation ? 'saved' : 'taken'

      const scoreId = (await transaction.get(profile)).get('scoreId') as string | undefined
      if (!scoreId) throw new Error('Nickname registration required')
      const score = doc(db, 'ranking', scoreId)
      transaction.set(status, { kind })
      transaction.set(doc(db, 'colors', id), { kind, hex, uid, confirmedAt: serverTimestamp() })
      transaction.set(receipt, { operation })
      transaction.update(profile, { lastCharacter: id })
      transaction.update(score, { count: increment(1) })
      if (writeProgress) transaction.update(doc(db, 'progress', progressShard(kind, id)), {
        [`confirmed.${id}`]: true,
        lastId: id,
      })
      return 'saved'
    })
  } catch (error) {
    // Rules can reject a competing write before the SDK retries the transaction.
    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      const claimed = await getDocFromServer(status)
      if (claimed.exists()) {
        const previous = await getDocFromServer(receipt)
        return previous.get('operation') === operation ? 'saved' : 'taken'
      }
    }
    throw error
  }
}
