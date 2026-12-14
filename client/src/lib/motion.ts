import type { Transition, Variants } from 'motion/react';

/**
 * Hush motion tokens. One vocabulary everywhere keeps the app feeling calm and consistent:
 * - arrivals ease out (fast start, soft landing), departures are quicker and smaller;
 * - springs never overshoot (bounce 0) except for rare, celebratory moments;
 * - only transform, opacity and filter animate.
 * Reduced motion: <MotionConfig reducedMotion="user"> (main.tsx) drops the movement and keeps fades.
 */

/** Arrivals: quick start, soft landing. */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
/** Things changing while on screen. */
export const EASE_IN_OUT = [0.65, 0, 0.35, 1] as const;
/** Departures. */
export const EASE_IN = [0.4, 0, 1, 1] as const;
/** iOS sheet curve: sheets and drawers. */
export const EASE_DRAWER = [0.32, 0.72, 0, 1] as const;

/** Default UI spring: smooth deceleration, no overshoot. */
export const spring: Transition = { type: 'spring', duration: 0.45, bounce: 0 };
/** Small things that should feel immediate (pills, indicators). */
export const springQuick: Transition = { type: 'spring', duration: 0.32, bounce: 0 };
/** Rare, celebratory moments only (Jam code reveal, like). */
export const springLively: Transition = { type: 'spring', duration: 0.55, bounce: 0.18 };

/** "Materialise": a single element coming into focus. Use for headers, cards, codes — not long lists. */
export const materialize: Variants = {
  hidden: { opacity: 0, y: 8, filter: 'blur(4px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: spring },
  exit: { opacity: 0, y: -4, filter: 'blur(2px)', transition: { duration: 0.16, ease: EASE_IN } },
};

/** List rows: opacity + a small rise only — blur on 20 rows at once is too heavy for cheap phones. */
export const listItem: Variants = {
  hidden: { opacity: 0, y: 6 },
  show: { opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE_OUT } },
};

export const staggerList: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.03 } },
};
