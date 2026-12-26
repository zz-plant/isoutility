import type { Bundle, ValueFunction, WeightSet } from "./schema";

/** Normalize non-negative weights; ignores non-positive and non-finite values. */
export function normalizeWeights(raw: Record<string, number>): WeightSet {
	const clean: Record<string, number> = {};
	let sum = 0;
	for (const [term, value] of Object.entries(raw)) {
		if (Number.isFinite(value) && value > 0) {
			clean[term] = value;
			sum += value;
		}
	}
	const normalized: Record<string, number> = {};
	if (sum > 0)
		for (const [term, value] of Object.entries(clean))
			normalized[term] = value / sum;
	return { raw: clean, normalized };
}

/** Piecewise-linear value in [0, 1], clamped at the ends. */
export function piecewiseValue(fn: ValueFunction, value: number): number {
	const points = [...fn.points].sort((a, b) => a[0] - b[0]);
	if (!points.length) return 0;
	if (value <= points[0][0]) return points[0][1];
	const last = points[points.length - 1];
	if (value >= last[0]) return last[1];
	for (let i = 1; i < points.length; i++) {
		const [x1, y1] = points[i];
		const [x0, y0] = points[i - 1];
		if (value <= x1) {
			const t = x1 === x0 ? 0 : (value - x0) / (x1 - x0);
			return y0 + t * (y1 - y0);
		}
	}
	return last[1];
}

/** Additive utility under the reader's normalized weights. */
export function evaluateUtility(
	bundle: Bundle,
	weights: WeightSet,
	valueFns: ValueFunction[],
): number {
	let total = 0;
	for (const fn of valueFns) {
		const w = weights.normalized[fn.term] ?? 0;
		if (w <= 0) continue;
		const value = bundle.terms[fn.term];
		if (typeof value !== "number") continue;
		const v = piecewiseValue(fn, value);
		total += w * (fn.direction === "higher-better" ? v : 1 - v);
	}
	return total;
}
