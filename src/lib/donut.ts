// Donut geometry. Angles are radians measured clockwise from 12 o'clock.
// Geometry only: amounts never pass through here as floats, just their proportions.

export interface Arc {
  start: number
  end: number
}

const TAU = Math.PI * 2

/**
 * One arc per part, in order, proportional to its value. Each arc is trimmed by half a gap on both
 * ends (`gapPx` of arc length at radius `r`) so neighbours are separated by the surface colour, and
 * never shrinks below `minDeg` so a tiny part stays visible.
 */
export function donutArcs(values: number[], r: number, gapPx = 2, minDeg = 2): Arc[] {
  const total = values.reduce((s, v) => s + v, 0)
  if (total <= 0) return []
  const gap = gapPx / r
  const min = (minDeg * Math.PI) / 180
  let cursor = 0
  return values.map((v) => {
    const span = (v / total) * TAU
    let start = cursor + gap / 2
    let end = cursor + span - gap / 2
    if (end - start < min) {
      const mid = cursor + span / 2
      start = mid - min / 2
      end = mid + min / 2
    }
    cursor += span
    return { start, end }
  })
}

/** SVG path for a stroked arc centred on (cx, cy). */
export function arcPath(cx: number, cy: number, r: number, { start, end }: Arc): string {
  const at = (a: number) => `${(cx + r * Math.sin(a)).toFixed(2)} ${(cy - r * Math.cos(a)).toFixed(2)}`
  const large = end - start > Math.PI ? 1 : 0
  return `M ${at(start)} A ${r} ${r} 0 ${large} 1 ${at(end)}`
}
