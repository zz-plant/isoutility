import type { ValueFunction, WeightSet } from "./schema.js";
import { normalizeWeights, valueFunctionSpan } from "./utility.js";

/**
 * SWING-style weights: the most important term gets 100 points, every other
 * term gets points relative to that swing. Missing terms default to 0.
 */
export function swingWeights(
	mostImportant: string,
	points: Record<string, number>,
): WeightSet {
	const raw: Record<string, number> = { [mostImportant]: 100 };
	for (const [term, value] of Object.entries(points)) {
		if (term === mostImportant) continue;
		if (Number.isFinite(value) && value >= 0 && value <= 100) raw[term] = value;
	}
	return normalizeWeights(raw);
}

/** One plain-English MRS prompt; the answer is the cash amount at indifference. */
export function mrsPrompt(
	termLabel: string,
	change: string,
	cashLabel = "additional annual base salary",
): string {
	return `How much ${cashLabel} would make you indifferent to ${change} in ${termLabel}?`;
}

/**
 * Convert MRS answers (term -> cash indifference for `changeSize[term]`) into
 * normalized MAUT swing weights.
 *
 * Pass `valueFnsOrSpans` (either the `ValueFunction[]` array or a
 * `Record<string, number>` of domain spans `max - min`) whenever terms have
 * different units (e.g. dollars vs. call nights) so each weight scales by the
 * term's full value-function swing rather than per-unit cash alone.
 */
export function weightsFromMrs(
	cashForChange: Record<string, number>,
	changeSize: Record<string, number> = {},
	valueFnsOrSpans?: ValueFunction[] | Record<string, number>,
): WeightSet {
	const spans: Record<string, number> = {};
	if (Array.isArray(valueFnsOrSpans)) {
		for (const fn of valueFnsOrSpans) {
			spans[fn.term] = valueFunctionSpan(fn);
		}
	} else if (valueFnsOrSpans) {
		for (const [term, span] of Object.entries(valueFnsOrSpans)) {
			if (Number.isFinite(span) && span > 0) spans[term] = span;
		}
	}

	const raw: Record<string, number> = {};
	for (const [term, cash] of Object.entries(cashForChange)) {
		const change = Math.abs(changeSize[term] ?? 1) || 1;
		const span = spans[term] ?? 1;
		if (Number.isFinite(cash) && cash >= 0) {
			raw[term] = (cash / change) * span;
		}
	}
	return normalizeWeights(raw);
}

/** Descriptive alias for callers using the README vocabulary. */
export const calibratePreferences = weightsFromMrs;
