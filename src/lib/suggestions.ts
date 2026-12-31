// The "Add giving" suggestion (ADR-0007). Four ordinary expense Categories that become
// Subscriptions in the Giving group, never created unless the User taps the suggestion.
export const GIVING: { name: string; icon: string }[] = [
  { name: 'Charity', icon: 'hand-heart' },
  { name: 'Community fund', icon: 'gift' },
  { name: 'Family support', icon: 'heart-pulse' },
  { name: 'School fund', icon: 'coins' },
]

/** Day-to-day suggestions with no amount: shown as ready rows until a number is typed. */
export const DAILY_SUGGESTIONS: string[] = ['Food', 'Transport']
