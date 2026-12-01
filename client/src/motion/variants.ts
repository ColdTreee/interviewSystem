import type { Transition, Variants } from 'framer-motion';

/** Fluent 2 Easing Curves */
export const FLUENT_EASE_DECELERATE: [number, number, number, number] = [0.1, 0.9, 0.2, 1];
export const FLUENT_EASE_ACCELERATE: [number, number, number, number] = [0.9, 0.1, 1, 0.2];
export const FLUENT_EASE_STANDARD: [number, number, number, number] = [0.33, 0, 0.67, 1];

/** Physical Spring Presets */
export const springSnappy: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.85
};

export const springGentle: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 30,
  mass: 0.95
};

export const springModal: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 28,
  mass: 0.85
};

export const springDrawer: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 36,
  mass: 0.9
};

export const springLayout: Transition = {
  type: 'spring',
  stiffness: 350,
  damping: 32
};

/** View / Tab Switching Transition */
export const pageTransitionVariants: Variants = {
  initial: { opacity: 0, y: 12 },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.24,
      ease: FLUENT_EASE_DECELERATE
    }
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: {
      duration: 0.16,
      ease: FLUENT_EASE_STANDARD
    }
  }
};

/** Staggered Container & Card Entrance */
export const staggerContainer: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.02
    }
  }
};

export const staggerFastContainer: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.032,
      delayChildren: 0.01
    }
  }
};

export const staggerCard: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.985 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      type: 'spring',
      stiffness: 380,
      damping: 30
    }
  }
};

export const staggerPopItem: Variants = {
  hidden: { opacity: 0, scale: 0.86 },
  show: {
    opacity: 1,
    scale: 1,
    transition: {
      type: 'spring',
      stiffness: 440,
      damping: 26
    }
  }
};
