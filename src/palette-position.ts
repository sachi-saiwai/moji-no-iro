export function palettePosition(hex: string) {
  const [red, green, blue] = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255)
  const max = Math.max(red, green, blue)
  const delta = max - Math.min(red, green, blue)
  if (!delta) return { x: 50, y: 50 }

  const sector = red === max ? (green - blue) / delta
    : green === max ? 2 + (blue - red) / delta : 4 + (red - green) / delta
  const angle = sector * Math.PI / 3
  const radius = 50 * delta / max
  return { x: 50 - Math.sin(angle) * radius, y: 50 - Math.cos(angle) * radius }
}
