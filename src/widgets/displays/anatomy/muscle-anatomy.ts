import type { MuscleGroup } from "../hevy-shared.js";

/** react-body-highlighter muscle name (a subset of all human muscles). */
export type HighlighterMuscle =
  | "trapezius"
  | "upper-back"
  | "lower-back"
  | "chest"
  | "biceps"
  | "triceps"
  | "forearm"
  | "back-deltoids"
  | "front-deltoids"
  | "abs"
  | "obliques"
  | "adductor"
  | "abductors"
  | "hamstring"
  | "quadriceps"
  | "calves"
  | "gluteal"
  | "neck";

/** Maps our canonical taxonomy → the highlighter library's strings. Some
 *  canonical groups split across multiple highlighter regions (e.g.
 *  "shoulders" highlights both front and back deltoids). */
export const CANONICAL_TO_HIGHLIGHTER: Record<MuscleGroup, HighlighterMuscle[]> = {
  chest: ["chest"],
  back: ["upper-back"],
  lats: ["lower-back", "upper-back"],
  traps: ["trapezius"],
  shoulders: ["front-deltoids", "back-deltoids"],
  biceps: ["biceps"],
  triceps: ["triceps"],
  forearms: ["forearm"],
  abs: ["abs"],
  obliques: ["obliques"],
  quadriceps: ["quadriceps"],
  hamstrings: ["hamstring"],
  glutes: ["gluteal"],
  calves: ["calves"],
  neck: ["neck"],
};

/** Which silhouette renders a marker for each muscle. */
export const MUSCLE_VIEW: Record<MuscleGroup, "front" | "back" | "both"> = {
  chest: "front",
  back: "back",
  lats: "back",
  traps: "back",
  shoulders: "both",
  biceps: "front",
  triceps: "back",
  forearms: "both",
  abs: "front",
  obliques: "front",
  quadriceps: "front",
  hamstrings: "back",
  glutes: "back",
  calves: "back",
  neck: "both",
};

/** Approximate anchor coordinates for leader lines, normalized to the
 *  silhouette container (% of width × % of height). The library renders into
 *  a fixed aspect ratio so these values stay stable. */
export const MUSCLE_ANCHORS_FRONT: Partial<Record<MuscleGroup, { x: number; y: number }>> = {
  chest: { x: 50, y: 22 },
  shoulders: { x: 32, y: 17 },
  biceps: { x: 27, y: 25 },
  forearms: { x: 22, y: 36 },
  abs: { x: 50, y: 35 },
  obliques: { x: 38, y: 36 },
  quadriceps: { x: 42, y: 60 },
  neck: { x: 50, y: 9 },
};

export const MUSCLE_ANCHORS_BACK: Partial<Record<MuscleGroup, { x: number; y: number }>> = {
  traps: { x: 50, y: 14 },
  back: { x: 50, y: 23 },
  lats: { x: 38, y: 30 },
  shoulders: { x: 30, y: 18 },
  triceps: { x: 26, y: 25 },
  forearms: { x: 22, y: 36 },
  glutes: { x: 50, y: 50 },
  hamstrings: { x: 42, y: 62 },
  calves: { x: 42, y: 80 },
  neck: { x: 50, y: 9 },
};
