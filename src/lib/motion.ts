import type { Transition, Variants } from "motion/react";

/**
 * Centralized motion tokens for CleanerPeak.
 * Every UI component uses these durations, easings, and springs so
 * interactions feel cohesive and honor prefers-reduced-motion.
 */
export const MOTION_DURATION = {
  instant: 0.1,
  fast: 0.16,
  normal: 0.22,
  slow: 0.34,
  counter: 0.65,
} as const;

export const MOTION_EASING = {
  standard: [0.22, 1, 0.36, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
} as const;

export const MOTION_SPRING = {
  snappy: {
    type: "spring",
    stiffness: 460,
    damping: 32,
    mass: 0.8,
  } satisfies Transition,
  gentle: {
    type: "spring",
    stiffness: 320,
    damping: 28,
    mass: 0.9,
  } satisfies Transition,
  switchThumb: {
    type: "spring",
    stiffness: 520,
    damping: 34,
  } satisfies Transition,
  drawer: {
    type: "spring",
    stiffness: 360,
    damping: 34,
  } satisfies Transition,
} as const;

export const MOTION_TRANSITION = {
  fast: {
    duration: MOTION_DURATION.fast,
    ease: MOTION_EASING.standard,
  } satisfies Transition,
  normal: {
    duration: MOTION_DURATION.normal,
    ease: MOTION_EASING.standard,
  } satisfies Transition,
  slow: {
    duration: MOTION_DURATION.slow,
    ease: MOTION_EASING.standard,
  } satisfies Transition,
} as const;

export const FADE_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: MOTION_TRANSITION.fast },
  exit: { opacity: 0, transition: { duration: MOTION_DURATION.instant } },
};

export const SCALE_POP_VARIANTS: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: 6 },
  visible: { opacity: 1, scale: 1, y: 0, transition: MOTION_SPRING.snappy },
  exit: { opacity: 0, scale: 0.97, y: 4, transition: { duration: MOTION_DURATION.instant } },
};

export const STAGGER_CONTAINER_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.04,
      delayChildren: 0.02,
    },
  },
};

export const STAGGER_ITEM_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: MOTION_TRANSITION.normal,
  },
};
