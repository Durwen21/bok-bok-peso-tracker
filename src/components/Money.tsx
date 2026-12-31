import { moneyParts, spokenMoney } from '@/lib/money'

type Size = 'hero' | 'xl' | 'lg' | 'md' | 'sm'
/**
 * expense  -> "−" sign, ink
 * income   -> "+" sign, leaf
 * transfer -> no sign, ink-2 (a Transfer is not income or expense)
 * neutral  -> sign follows the value (balances), ink
 */
type Kind = 'expense' | 'income' | 'transfer' | 'neutral'

// all money is Nunito (it carries ₱ and tabular digits; Fredoka has neither).
const SIZE: Record<Size, { text: string; symbol: string }> = {
  hero: { text: 'text-[44px] leading-[48px] lg:text-[56px] lg:leading-[60px]', symbol: 'text-[0.8em]' },
  xl: { text: 'text-[40px] leading-[44px]', symbol: 'text-[0.8em]' },
  lg: { text: 'text-[26px] leading-[30px]', symbol: 'text-[0.8em]' },
  md: { text: 'text-[17px] leading-6', symbol: 'text-[0.8em]' },
  sm: { text: 'text-[15px] leading-5', symbol: 'text-[0.8em]' },
}

interface MoneyProps {
  /** Unsigned magnitude for expense/income/transfer; signed value for neutral. Integer centavos. */
  centavos: number
  kind?: Kind
  size?: Size
  /** On the avocado hero card: full-contrast on-hero colour, no dimming. */
  onHero?: boolean
  className?: string
}

/** The one place amounts are rendered. */
export function Money({ centavos, kind = 'neutral', size = 'md', onHero = false, className = '' }: MoneyProps) {
  const magnitude = Math.abs(centavos)
  const { peso, centavo } = moneyParts(magnitude)

  let sign = ''
  let tone = onHero ? 'text-on-hero' : 'text-ink'
  if (kind === 'expense') sign = '−'
  else if (kind === 'income') {
    sign = '+'
    if (!onHero) tone = 'text-leaf'
  } else if (kind === 'transfer') {
    if (!onHero) tone = 'text-ink-2'
  } else if (centavos < 0) sign = '−'

  const spoken = spokenMoney(magnitude)
  const label =
    kind === 'expense' ? `Expense, ${spoken}`
    : kind === 'income' ? `Income, ${spoken}`
    : kind === 'transfer' ? `Transfer, ${spoken}`
    : `${centavos < 0 ? 'Minus ' : ''}${spoken}`

  // Peso strong, centavos quieter. Income keeps full leaf and the hero keeps full on-hero
  // (contrast-verified); there centavos differ by weight only.
  const keepTone = kind === 'income' || onHero
  const s = SIZE[size]
  return (
    <span className={`money ${s.text} ${tone} ${className}`}>
      <span className="sr-only">{label}</span>
      <span aria-hidden="true">
        {sign}
        <span className={`${s.symbol} font-semibold ${keepTone ? '' : 'text-ink-2'}`}>{'₱'}</span>
        <span className="font-extrabold">{' '}{peso}</span>
        <span className={`font-semibold ${keepTone ? '' : 'text-ink-3'}`}>.{centavo}</span>
      </span>
    </span>
  )
}
