import type { Bundle, Constraint, Friction, ValueFunction, WeightSet } from "./schema.js";
export type IsoUtilityOptions = {
    weights: WeightSet;
    valueFns: ValueFunction[];
    targetUtility: number;
    tolerance?: number;
    constraints?: Constraint[];
    /** Optional friction by term; lower friction alternatives sort first. */
    friction?: Record<string, Friction>;
    /** Optional downside / ruin guard; candidates returning false are rejected before matching. */
    downsideBound?: (bundle: Bundle) => boolean;
    /** When true, reject bundles missing any weighted term. */
    requireFullCoverage?: boolean;
    maxResults?: number;
};
export type EvaluatedBundle = {
    bundle: Bundle;
    utility: number;
    friction: number;
    deltaFromTarget: number;
};
export type IsoUtilityResult = {
    bundles: Bundle[];
    evaluated: EvaluatedBundle[];
    targetUtility: number;
    tolerance: number;
    assumptions: string[];
};
export type SynthesizeIsoUtilityOptions = Omit<IsoUtilityOptions, "targetUtility"> & {
    /** Target utility to match; defaults to evaluateUtility(base). */
    targetUtility?: number;
    /** Terms that the synthesizer may not change (unless clamped by constraints). */
    lockedTerms?: string[];
    /** Optional rounding step per numeric term (e.g. 1000 for salary, 1 for call nights). */
    stepSizes?: Record<string, number>;
};
export declare function satisfiesConstraints(bundle: Bundle, constraints: Constraint[]): boolean;
/**
 * Pick candidate bundles whose utility sits within tolerance of targetUtility
 * and whose terms satisfy constraints and any downside bound. Returns
 * equal-utility alternatives under the reader's weights, never a recommendation.
 */
export declare function isoUtilityBundles(candidates: Bundle[], options: IsoUtilityOptions, base?: Bundle): IsoUtilityResult;
/**
 * Synthesize equal-utility counteroffer bundles by analytically inverting
 * piecewise ValueFunctions against constraints, friction scores, and optional
 * downside bounds.
 */
export declare function synthesizeIsoUtilityBundles(base: Bundle, options: SynthesizeIsoUtilityOptions): IsoUtilityResult;
/** Descriptive alias for callers using the README vocabulary. */
export declare const generateIsoUtilityBundles: typeof isoUtilityBundles;
