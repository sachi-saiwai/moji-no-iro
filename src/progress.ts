export const progressBuckets = 4

export function progressShard(kind: string, id: string) {
  return `${kind}-${parseInt(id.slice(-1), 16) % progressBuckets}`
}
