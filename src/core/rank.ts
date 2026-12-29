/** Accept a percentage or a position/group size. Both profile and chat use the same convention. */
export function rankPercent(input: string): number | undefined {
  const text = input.normalize('NFKC').trim()
  const counts = text.match(/^(\d{1,5})\s*\/\s*(\d{1,5})$/)
  if (counts) {
    const position = Number(counts[1])
    const size = Number(counts[2])
    if (position < 1 || position > size) return
    // A rounded percentage must not improve a borderline rank.
    return Math.ceil((10000 * position) / size) / 100
  }
  const raw = text.match(/^(\d{1,3}(?:\.\d{1,2})?)\s*%?$/)?.[1]
  const value = Number(raw)
  if (value > 0 && value <= 100) return value
}
