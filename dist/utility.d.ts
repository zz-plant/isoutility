import type { Bundle, CategoricalValueFunction, NumericValueFunction, TermValue, UtilityBreakdown, ValueFunction, WeightSet } from "./schema.js";
export declare function isNumericValueFunction(fn: ValueFunction): fn is NumericValueFunction;
export declare function isCategoricalValueFunction(fn: ValueFunction): fn is CategoricalValueFunction;
/** Normalize non-negative weights; ignores non-positive and non-finite values. */
export declare function normalizeWeights(raw: Record<string, number>): WeightSet;
/** Piecewise-linear raw score in [0, 1], clamped at the ends. */
export declare function piecewiseValue(fn: NumericValueFunction, value: number): number;
/** Oriented term utility in [0, 1] for a numeric or categorical ValueFunction. */
export declare function evaluateTermUtility(fn: ValueFunction, value: TermValue): number | null;
/**
 * Invert a numeric ValueFunction: given a target oriented utility in [0, 1],
 * returns the x value that achieves that utility, or null if unreachable.
 */
export declare function invertPiecewiseValue(fn: NumericValueFunction, targetUtility: number): number | null;
/** Domain span (maxX - minX) of a numeric value function, or 1 for categorical. */
export declare function valueFunctionSpan(fn: ValueFunction): number;
/** Detailed additive utility breakdown, including missing weighted terms and coverage. */
export declare function evaluateUtilityBreakdown(bundle: Bundle, weights: WeightSet, valueFns: ValueFunction[]): UtilityBreakdown;
/** Additive utility under the reader's normalized weights. */
export declare function evaluateUtility(bundle: Bundle, weights: WeightSet, valueFns: ValueFunction[]): number;
