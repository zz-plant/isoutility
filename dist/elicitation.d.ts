import type { ValueFunction, WeightSet } from "./schema.js";
/**
 * SWING-style weights: the most important term gets 100 points, every other
 * term gets points relative to that swing. Missing terms default to 0.
 */
export declare function swingWeights(mostImportant: string, points: Record<string, number>): WeightSet;
/** One plain-English MRS prompt; the answer is the cash amount at indifference. */
export declare function mrsPrompt(termLabel: string, change: string, cashLabel?: string): string;
/**
 * Convert MRS answers (term -> cash indifference for `changeSize[term]`) into
 * normalized MAUT swing weights.
 *
 * Pass `valueFnsOrSpans` (either the `ValueFunction[]` array or a
 * `Record<string, number>` of domain spans `max - min`) whenever terms have
 * different units (e.g. dollars vs. call nights) so each weight scales by the
 * term's full value-function swing rather than per-unit cash alone.
 */
export declare function weightsFromMrs(cashForChange: Record<string, number>, changeSize?: Record<string, number>, valueFnsOrSpans?: ValueFunction[] | Record<string, number>): WeightSet;
/** Descriptive alias for callers using the README vocabulary. */
export declare const calibratePreferences: typeof weightsFromMrs;
