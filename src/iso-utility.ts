import type {
	Bundle,
	Constraint,
	Friction,
	NumericValueFunction,
	TermValue,
	ValueFunction,
	WeightSet,
} from "./schema.js";
import {
	evaluateTermUtility,
	evaluateUtilityBreakdown,
	invertPiecewiseValue,
	isNumericValueFunction,
} from "./utility.js";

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

export type SynthesizeIsoUtilityOptions = Omit<
	IsoUtilityOptions,
	"targetUtility"
> & {
	/** Target utility to match; defaults to evaluateUtility(base). */
	targetUtility?: number;
	/** Terms that the synthesizer may not change (unless clamped by constraints). */
	lockedTerms?: string[];
	/** Optional rounding step per numeric term (e.g. 1000 for salary, 1 for call nights). */
	stepSizes?: Record<string, number>;
};

export function satisfiesConstraints(
	bundle: Bundle,
	constraints: Constraint[],
): boolean {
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

function canonicalTermsKey(terms: Record<string, TermValue>): string {
	const entries = Object.entries(terms).sort(([a], [b]) => a.localeCompare(b));
	return JSON.stringify(entries);
}

/**
 * Pick candidate bundles whose utility sits within tolerance of targetUtility
 * and whose terms satisfy constraints and any downside bound. Returns
 * equal-utility alternatives under the reader's weights, never a recommendation.
 */
export function isoUtilityBundles(
	candidates: Bundle[],
	options: IsoUtilityOptions,
	base?: Bundle,
): IsoUtilityResult {
	const tolerance = options.tolerance ?? 0.005;
	const constraints = options.constraints ?? [];
	const seen = new Set<string>();
	const scored: EvaluatedBundle[] = [];

	for (const bundle of candidates) {
		if (!satisfiesConstraints(bundle, constraints)) continue;
		if (options.downsideBound && !options.downsideBound(bundle)) continue;
		const breakdown = evaluateUtilityBreakdown(
			bundle,
			options.weights,
			options.valueFns,
		);
		if (options.requireFullCoverage && breakdown.missingTerms.length > 0) {
			continue;
		}
		const deltaFromTarget = breakdown.utility - options.targetUtility;
		if (Math.abs(deltaFromTarget) > tolerance) continue;
		scored.push({
			bundle,
			utility: breakdown.utility,
			friction: frictionOf(bundle, base, options.friction ?? {}),
			deltaFromTarget,
		});
	}

	scored.sort(
		(a, b) =>
			a.friction - b.friction ||
			Math.abs(a.deltaFromTarget) - Math.abs(b.deltaFromTarget) ||
			a.bundle.name.localeCompare(b.bundle.name),
	);

	const bundles: Bundle[] = [];
	const evaluated: EvaluatedBundle[] = [];
	const maxResults = options.maxResults ?? 3;
	for (const entry of scored) {
		const key = canonicalTermsKey(entry.bundle.terms);
		if (seen.has(key)) continue;
		seen.add(key);
		bundles.push(entry.bundle);
		evaluated.push(entry);
		if (bundles.length >= maxResults) break;
	}

	return {
		bundles,
		evaluated,
		targetUtility: options.targetUtility,
		tolerance,
		assumptions: [
			"Utility is additive under the reader's stated weights.",
			"Bundles are equal-utility alternatives within tolerance, not recommendations.",
		],
	};
}

function snapToStep(value: number, step: number | undefined): number {
	if (!step || !Number.isFinite(step) || step <= 0) {
		return Math.round(value * 100) / 100;
	}
	return Math.round(value / step) * step;
}

function clampNumeric(value: number, constraint?: Constraint): number {
	let v = value;
	if (constraint?.min !== undefined && v < constraint.min) v = constraint.min;
	if (constraint?.max !== undefined && v > constraint.max) v = constraint.max;
	return v;
}

/**
 * Synthesize equal-utility counteroffer bundles by analytically inverting
 * piecewise ValueFunctions against constraints, friction scores, and optional
 * downside bounds.
 */
export function synthesizeIsoUtilityBundles(
	base: Bundle,
	options: SynthesizeIsoUtilityOptions,
): IsoUtilityResult {
	const constraints = options.constraints ?? [];
	const friction = options.friction ?? {};
	const locked = new Set(options.lockedTerms ?? []);
	const stepSizes = options.stepSizes ?? {};
	const tolerance = options.tolerance ?? 0.005;
	const constraintByTerm = new Map<string, Constraint>();
	for (const c of constraints) constraintByTerm.set(c.term, c);

	const baseBreakdown = evaluateUtilityBreakdown(
		base,
		options.weights,
		options.valueFns,
	);
	const targetUtility = options.targetUtility ?? baseBreakdown.utility;

	// Build a constrained starting seed by clamping any out-of-band numeric terms.
	const seedTerms: Record<string, TermValue> = { ...base.terms };
	const clampedTerms = new Set<string>();
	for (const c of constraints) {
		const current = seedTerms[c.term];
		if (typeof current === "number") {
			const clamped = clampNumeric(current, c);
			if (clamped !== current) {
				seedTerms[c.term] = clamped;
				clampedTerms.add(c.term);
			}
		} else if (c.allowed && c.allowed.length > 0 && current !== undefined) {
			if (!c.allowed.includes(current)) {
				seedTerms[c.term] = c.allowed[0];
				clampedTerms.add(c.term);
			}
		}
	}

	const numericFns: NumericValueFunction[] = options.valueFns.filter(
		(fn): fn is NumericValueFunction =>
			isNumericValueFunction(fn) &&
			(options.weights.normalized[fn.term] ?? 0) > 0,
	);

	// Order negotiable levers from lowest to highest friction.
	const levers = numericFns
		.filter((fn) => !locked.has(fn.term) && !clampedTerms.has(fn.term))
		.sort(
			(a, b) =>
				FRICTION_SCORE[friction[a.term] ?? "medium"] -
					FRICTION_SCORE[friction[b.term] ?? "medium"] ||
				a.term.localeCompare(b.term),
		);

	const candidates: Bundle[] = [];
	const pushCandidate = (id: string, name: string, terms: Record<string, TermValue>) => {
		candidates.push({ id, name, terms });
	};

	const solveFromSeed = (
		seed: Record<string, TermValue>,
		seedPrefix: string,
		activeLevers: NumericValueFunction[],
	) => {
		const seedBundle: Bundle = { id: seedPrefix, name: seedPrefix, terms: seed };
		const currentUtility = evaluateUtilityBreakdown(
			seedBundle,
			options.weights,
			options.valueFns,
		).utility;
		const gap = targetUtility - currentUtility;

		if (Math.abs(gap) <= tolerance) {
			pushCandidate(seedPrefix, seedPrefix, seed);
		}

		// 1-lever exact inversion
		for (const fn of activeLevers) {
			const w = options.weights.normalized[fn.term] ?? 0;
			const curVal = seed[fn.term];
			if (w <= 0 || typeof curVal !== "number") continue;
			const curU = evaluateTermUtility(fn, curVal);
			if (curU === null) continue;
			const reqU = curU + gap / w;
			if (reqU < -1e-6 || reqU > 1 + 1e-6) continue;
			const rawX = invertPiecewiseValue(fn, Math.min(1, Math.max(0, reqU)));
			if (rawX === null) continue;
			const snapped = snapToStep(rawX, stepSizes[fn.term]);
			const nextTerms = { ...seed, [fn.term]: snapped };
			pushCandidate(
				`${seedPrefix}-${fn.term}`,
				`Adjust ${fn.term}`,
				nextTerms,
			);
		}

		// 2-lever blended inversions (25/75, 50/50, 75/25)
		const splits = [0.5, 0.25, 0.75];
		for (let i = 0; i < activeLevers.length; i++) {
			for (let j = i + 1; j < activeLevers.length; j++) {
				const fnA = activeLevers[i];
				const fnB = activeLevers[j];
				const wA = options.weights.normalized[fnA.term] ?? 0;
				const wB = options.weights.normalized[fnB.term] ?? 0;
				const valA = seed[fnA.term];
				const valB = seed[fnB.term];
				if (
					wA <= 0 ||
					wB <= 0 ||
					typeof valA !== "number" ||
					typeof valB !== "number"
				) {
					continue;
				}
				const uA = evaluateTermUtility(fnA, valA);
				const uB = evaluateTermUtility(fnB, valB);
				if (uA === null || uB === null) continue;

				for (const split of splits) {
					const reqA = uA + (gap * split) / wA;
					const reqB = uB + (gap * (1 - split)) / wB;
					if (
						reqA < -1e-6 ||
						reqA > 1 + 1e-6 ||
						reqB < -1e-6 ||
						reqB > 1 + 1e-6
					) {
						continue;
					}
					const xA = invertPiecewiseValue(fnA, Math.min(1, Math.max(0, reqA)));
					const xB = invertPiecewiseValue(fnB, Math.min(1, Math.max(0, reqB)));
					if (xA === null || xB === null) continue;
					const nextTerms = {
						...seed,
						[fnA.term]: snapToStep(xA, stepSizes[fnA.term]),
						[fnB.term]: snapToStep(xB, stepSizes[fnB.term]),
					};
					pushCandidate(
						`${seedPrefix}-${fnA.term}-${fnB.term}-${Math.round(split * 100)}`,
						`Blend ${fnA.term} + ${fnB.term}`,
						nextTerms,
					);
				}
			}
		}
	};

	if (clampedTerms.size > 0 || Math.abs(targetUtility - baseBreakdown.utility) > tolerance) {
		solveFromSeed(seedTerms, "constrained", levers);
	} else {
		// Base already satisfies constraints; generate lower-friction trades by
		// nudging higher-friction terms toward the institution's side and solving
		// for compensating lower-friction levers.
		const sortedByHighFriction = [...levers].sort(
			(a, b) =>
				FRICTION_SCORE[friction[b.term] ?? "medium"] -
				FRICTION_SCORE[friction[a.term] ?? "medium"],
		);
		for (const giveFn of sortedByHighFriction) {
			const curVal = seedTerms[giveFn.term];
			if (typeof curVal !== "number") continue;
			const curU = evaluateTermUtility(giveFn, curVal);
			if (curU === null) continue;
			for (const drop of [0.1, 0.2]) {
				const nudgedU = curU - drop;
				if (nudgedU < 0) continue;
				const nudgedX = invertPiecewiseValue(giveFn, nudgedU);
				if (nudgedX === null) continue;
				const snapped = clampNumeric(
					snapToStep(nudgedX, stepSizes[giveFn.term]),
					constraintByTerm.get(giveFn.term),
				);
				if (snapped === curVal) continue;
				const nudgedSeed = { ...seedTerms, [giveFn.term]: snapped };
				const otherLevers = levers.filter((fn) => fn.term !== giveFn.term);
				solveFromSeed(
					nudgedSeed,
					`trade-${giveFn.term}-${Math.round(drop * 100)}`,
					otherLevers,
				);
			}
		}
	}

	return isoUtilityBundles(
		candidates,
		{
			weights: options.weights,
			valueFns: options.valueFns,
			targetUtility,
			tolerance,
			constraints,
			friction,
			downsideBound: options.downsideBound,
			requireFullCoverage: options.requireFullCoverage,
			maxResults: options.maxResults ?? 5,
		},
		base,
	);
}

/** Descriptive alias for callers using the README vocabulary. */
export const generateIsoUtilityBundles = isoUtilityBundles;
