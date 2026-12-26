import type {
	Bundle,
	Constraint,
	Friction,
	ValueFunction,
	WeightSet,
} from "./schema";
import { evaluateUtility } from "./utility";

export type IsoUtilityOptions = {
	weights: WeightSet;
	valueFns: ValueFunction[];
	targetUtility: number;
	tolerance?: number;
	constraints?: Constraint[];
	/** Optional friction by term; lower friction alternatives sort first. */
	friction?: Record<string, Friction>;
	maxResults?: number;
};

export type IsoUtilityResult = {
	bundles: Bundle[];
	targetUtility: number;
	tolerance: number;
	assumptions: string[];
};

function satisfies(bundle: Bundle, constraints: Constraint[]): boolean {
	for (const c of constraints) {
		const value = bundle.terms[c.term];
		if (value === undefined) continue;
		if (c.allowed && !c.allowed.includes(value)) return false;
		if (typeof value === "number") {
			if (c.min !== undefined && value < c.min) return false;
			if (c.max !== undefined && value > c.max) return false;
		}
	}
	return true;
}

const FRICTION_SCORE: Record<Friction, number> = {
	low: 1,
	medium: 2,
	high: 3,
	"very-high": 4,
};

function frictionOf(
	bundle: Bundle,
	base: Bundle | undefined,
	friction: Record<string, Friction>,
): number {
	if (!base) return 0;
	let score = 0;
	for (const [term, value] of Object.entries(bundle.terms)) {
		if (base.terms[term] === value) continue;
		score += FRICTION_SCORE[friction[term] ?? "medium"];
	}
	return score;
}

/**
 * Pick candidate bundles whose utility sits within tolerance of targetUtility
 * and whose terms satisfy the caller's constraints. Returns equal-utility
 * alternatives under the reader's weights, never a ranking or recommendation.
 */
export function isoUtilityBundles(
	candidates: Bundle[],
	options: IsoUtilityOptions,
	base?: Bundle,
): IsoUtilityResult {
	const tolerance = options.tolerance ?? 0.005;
	const constraints = options.constraints ?? [];
	const seen = new Set<string>();
	const scored = candidates
		.filter((bundle) => satisfies(bundle, constraints))
		.map((bundle) => ({
			bundle,
			utility: evaluateUtility(bundle, options.weights, options.valueFns),
			friction: frictionOf(bundle, base, options.friction ?? {}),
		}))
		.filter(
			(entry) => Math.abs(entry.utility - options.targetUtility) <= tolerance,
		)
		.sort(
			(a, b) =>
				a.friction - b.friction || a.bundle.name.localeCompare(b.bundle.name),
		);
	const bundles: Bundle[] = [];
	for (const entry of scored) {
		const key = JSON.stringify(entry.bundle.terms);
		if (seen.has(key)) continue;
		seen.add(key);
		bundles.push(entry.bundle);
		if (bundles.length >= (options.maxResults ?? 3)) break;
	}
	return {
		bundles,
		targetUtility: options.targetUtility,
		tolerance,
		assumptions: [
			"Utility is additive under the reader's stated weights.",
			"Bundles are equal-utility alternatives within tolerance, not recommendations.",
		],
	};
}

/** Descriptive alias for callers using the README vocabulary. */
export const generateIsoUtilityBundles = isoUtilityBundles;
