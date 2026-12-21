import type { Transition, Variants } from "motion/react";

export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;

export const quick: Transition = { duration: 0.18, ease: EASE_OUT };
export const smooth: Transition = { duration: 0.26, ease: EASE_OUT };
export const layoutSpring: Transition = { type: "spring", duration: 0.4, bounce: 0.12 };

export const itemVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: smooth },
  exit: { opacity: 0, scale: 0.97, transition: { duration: 0.14, ease: EASE_OUT } },
};

export const popVariants: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: -4 },
  show: { opacity: 1, scale: 1, y: 0, transition: quick },
  exit: { opacity: 0, scale: 0.97, transition: { duration: 0.12, ease: EASE_OUT } },
};
