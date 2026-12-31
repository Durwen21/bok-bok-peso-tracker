/**
 * Motion language.
 *
 * Everything is CALM: soft springs, little overshoot, a small deliberate squish
 * only for the rare delight moments (the mascot's entrance). Import these named
 * transitions instead of writing spring numbers in components, so the whole app
 * moves as one material and retuning is a one-file change.
 *
 * Idle budget is zero: nothing here is meant to loop. Do not add `repeat: Infinity`.
 */
import type { Transition, Variants } from 'motion/react'

export const transitions = {
  /** Default move between two states; soft settle, no overshoot. */
  gentle: { type: 'spring', stiffness: 150, damping: 19 } satisfies Transition,
  /** Elements appearing on screen (cards, panels, text). */
  entrance: { type: 'spring', stiffness: 170, damping: 22 } satisfies Transition,
  /** Hover / tap / toggle feedback — quick but still soft. */
  snappy: { type: 'spring', stiffness: 300, damping: 26 } satisfies Transition,
  /** A touch of squish for the mascot's entrance. Use sparingly. */
  softBounce: { type: 'spring', stiffness: 220, damping: 14 } satisfies Transition,
  /** Pure opacity fade; also the reduced-motion substitute. */
  fade: { duration: 0.25, ease: 'easeOut' } satisfies Transition,
  /** Leave / exit. */
  exit: { duration: 0.22, ease: 'easeIn' } satisfies Transition,
} as const

/** Per-item delay for staggered lists/grids. */
export const stagger = 0.07

export const variants = {
  /** Fade + small rise. Pair `item` children under a `list` parent. */
  item: {
    hidden: { opacity: 0, y: 14 },
    show: { opacity: 1, y: 0, transition: transitions.entrance },
  } satisfies Variants,
  list: {
    hidden: {},
    show: { transition: { staggerChildren: stagger } },
  } satisfies Variants,
} as const
