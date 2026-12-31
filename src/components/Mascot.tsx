import { motion, useReducedMotion } from 'motion/react'
import type { CSSProperties } from 'react'
import { transitions } from '@/lib/motion'

/**
 * BokBok, the avocado buddy.
 *
 * Poses carry meaning — pick by moment, not by looks:
 *   wave      hello: sign-in, first-run welcome
 *   think     calm / waiting / brand mark: top bar, "not enough data", error dialogs
 *   smart     an explanation: Insights (v0.3)
 *   study     working with you: empty states, hero peek, import preview
 *   celebrate a quiet milestone ONLY: first account added, month fully allocated, import done
 *   desk      finance scene (BokBok at a desk with calculator, piggy bank, coins). Large sizes only
 *             (>= 140 px): sign-in, "no transactions yet"
 *   coins     finance scene (BokBok pointing at coins, bills and a chart). Large sizes only:
 *             "add your first account"
 *
 * Rules: never near an expense or overspend, never on the quick-add sheet, and no idle
 * float or any other infinite loop (idle motion budget is zero). One springy pop on
 * entrance; with reduced motion it is a plain fade.
 */
export type MascotPose = 'wave' | 'think' | 'smart' | 'study' | 'celebrate' | 'desk' | 'coins'

const SRC: Record<MascotPose, string> = {
  wave: '/images/avocado-wave.png',
  think: '/images/avocado-think.png',
  smart: '/images/avocado-smart.png',
  study: '/images/avocado-study.png',
  celebrate: '/images/avocado-celebrate.png',
  desk: '/images/avocado-desk.png',
  coins: '/images/avocado-coins.png',
}

const ALT: Record<MascotPose, string> = {
  wave: 'BokBok the avocado waving hello',
  think: 'BokBok the avocado thinking',
  smart: 'BokBok the avocado with glasses and a bright idea',
  study: 'BokBok the avocado holding a book and pencil',
  celebrate: 'BokBok the avocado celebrating',
  desk: 'BokBok the avocado at a desk with a calculator, a piggy bank and coins',
  coins: 'BokBok the avocado pointing at coins, banknotes and a growing chart',
}

interface Props {
  pose: MascotPose
  /** Rendered height in px (width auto, aspect preserved). Default 96. */
  size?: number
  /** Play the entrance pop on mount. Default true. */
  pop?: boolean
  className?: string
  style?: CSSProperties
  /** Pass '' for purely decorative use; otherwise a pose-appropriate label. */
  alt?: string
}

export function Mascot({ pose, size = 96, pop = true, className, style, alt }: Props) {
  const reduce = useReducedMotion()
  return (
    <motion.img
      src={SRC[pose]}
      alt={alt ?? ALT[pose]}
      className={className}
      draggable={false}
      initial={pop ? { opacity: 0, scale: reduce ? 1 : 0.55, y: reduce ? 0 : 14 } : false}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={pop ? (reduce ? transitions.fade : transitions.softBounce) : undefined}
      style={{
        height: size,
        width: 'auto',
        display: 'block',
        filter: 'var(--mascot-shadow)',
        WebkitUserSelect: 'none',
        userSelect: 'none',
        ...style,
      }}
    />
  )
}
