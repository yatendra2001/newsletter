/**
 * A small inline SVG chart. No charting library, no client JavaScript.
 *
 * Deliberately unlabelled and unadorned: it is here to show a shape, not to
 * be studied. If you want the numbers, they are in the table underneath.
 */
export function Sparkline({
  values,
  label,
  height = 40,
}: {
  values: number[]
  label: string
  height?: number
}) {
  if (values.length < 2) {
    return <div style={{ height }} aria-hidden="true" />
  }

  const width = 240
  const max = Math.max(...values, 1)
  const min = Math.min(...values, 0)
  const range = max - min || 1

  const point = (value: number, index: number) => {
    const x = (index / (values.length - 1)) * width
    const y = height - ((value - min) / range) * (height - 2) - 1
    return `${x.toFixed(2)},${y.toFixed(2)}`
  }

  const line = values.map(point).join(' ')
  const area = `0,${height} ${line} ${width},${height}`

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height={height}
      preserveAspectRatio="none"
      role="img"
      aria-label={`${label}: ${values.at(-1) ?? 0} most recently, ${max} at peak`}
      style={{ display: 'block', overflow: 'visible' }}
    >
      <polygon points={area} fill="var(--surface)" />
      <polyline
        points={line}
        fill="none"
        stroke="var(--text-muted)"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** A single number with its name underneath. No card, no border, no icon. */
export function Stat({
  label,
  value,
  note,
}: {
  label: string
  value: string | number
  note?: string
}) {
  return (
    <div>
      <div
        style={{
          fontFamily: 'var(--font-sans)',
          fontSize: 26,
          fontWeight: 500,
          lineHeight: 1.1,
          fontVariantNumeric: 'tabular-nums lining-nums',
          color: 'var(--text)',
        }}
      >
        {value}
      </div>
      <div className="label mt-2">{label}</div>
      {note ? (
        <div className="ui mt-1" style={{ fontSize: 13 }}>
          {note}
        </div>
      ) : null}
    </div>
  )
}
