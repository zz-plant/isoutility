import type { WeightSet } from "./schema";
import { normalizeWeights } from "./utility";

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

/** Convert MRS answers (term -> cash indifference) into relative weights. */
export function weightsFromMrs(
	cashForChange: Record<string, number>,
	changeSize: Record<string, number> = {},
): WeightSet {
	const raw: Record<string, number> = {};
	for (const [term, cash] of Object.entries(cashForChange)) {
		const change = Math.abs(changeSize[term] ?? 1) || 1;
		if (Number.isFinite(cash) && cash >= 0) raw[term] = cash / change;
	}
	return normalizeWeights(raw);
}

/** Descriptive alias for callers using the README vocabulary. */
export const calibratePreferences = weightsFromMrs;
