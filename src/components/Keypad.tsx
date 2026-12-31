import { Delete } from 'lucide-react'

const SIMPLE = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const
const CALC = [
  'back', 'AC', '%', '/',
  '7', '8', '9', '*',
  '4', '5', '6', '-',
  '1', '2', '3', '+',
  '00', '0', '.', '=',
] as const

const GLYPH: Record<string, string> = { '/': '÷', '*': '×', '-': '−', '+': '+', '%': '%', '=': '=', AC: 'AC' }
const LABEL: Record<string, string> = {
  back: 'Delete last digit', '.': 'Decimal point', '/': 'Divide', '*': 'Multiply', '-': 'Subtract',
  '+': 'Add', '%': 'Percent', '=': 'Equals', AC: 'Clear all', '00': 'Double zero',
}

function tone(k: string, calc: boolean): string {
  if (!calc) return 'text-ink'
  if (k === '=') return '!bg-avo text-on-avo'
  if (k === 'back' || k === 'AC') return 'bg-danger-tint text-danger'
  if ('+-*/%'.includes(k)) return 'bg-avo-tint text-avo'
  return 'text-ink'
}

/**
 * In-app amount keypad. Plain 3 x 4 digit pad by default; `calc` swaps in the
 * 4 x 5 calculator pad. Keys sink 3px on press.
 */
export function Keypad({ onKey, calc = false }: { onKey: (key: string) => void; calc?: boolean }) {
  const keys = calc ? CALC : SIMPLE
  return (
    <div className={`grid gap-2 pb-[3px] ${calc ? 'grid-cols-4' : 'grid-cols-3'}`} role="group" aria-label={calc ? 'Calculator keypad' : 'Amount keypad'}>
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => onKey(k)}
          aria-label={LABEL[k] ?? k}
          className={`key money flex items-center justify-center font-bold ${tone(k, calc)} ${
            calc ? 'h-11 text-[22px] leading-7' : 'h-12 text-[26px] leading-8 min-[700px]:h-[52px]'
          }`}
        >
          {k === 'back' ? <Delete size={calc ? 20 : 22} strokeWidth={2} aria-hidden="true" /> : (GLYPH[k] ?? k)}
        </button>
      ))}
    </div>
  )
}
