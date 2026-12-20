import { FirebaseError } from 'firebase/app'
import { doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore'
import type { Firestore } from 'firebase/firestore'
import type { Kind } from './data'

type Result = 'saved' | 'taken'

export async function commitColor(
  db: Firestore, uid: string, kind: Kind, id: string, hex: string, operation: string,
): Promise<Result> {
  const profile = doc(db, 'participants', uid)
  const receipt = doc(profile, 'receipts', id)
  const status = doc(db, 'confirmed', id)
  try {
    return await runTransaction<Result>(db, async transaction => {
      const [claimed, previous] = await Promise.all([transaction.get(status), transaction.get(receipt)])
      if (claimed.exists()) return previous.get('operation') === operation ? 'saved' : 'taken'

      const scoreId = (await transaction.get(profile)).get('scoreId') as string | undefined
      if (!scoreId) throw new Error('Nickname registration required')
      const score = doc(db, 'ranking', scoreId)
      const count = (await transaction.get(score)).get('count') as number
      transaction.set(status, { kind })
      transaction.set(doc(db, 'colors', id), { kind, hex, uid, confirmedAt: serverTimestamp() })
      transaction.set(receipt, { operation })
      transaction.update(profile, { lastCharacter: id })
      transaction.update(score, { count: count + 1 })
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
