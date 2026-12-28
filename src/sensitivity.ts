import type { TermValue } from "./schema.js";

export type ExpectedShortfallOptions = {
	/**
	 * "lower" (default): average the worst (1 - alpha) lowest outcomes (payoffs / net cash).
	 * "upper": average the worst (1 - alpha) highest outcomes (losses / liabilities).
	 */
	tail?: "lower" | "upper";
};

/** Mean of the worst (1-alpha) share of finite outcomes; alpha in [0, 1). */
export function expectedShortfall(
	values: number[],
	alpha = 0.95,
	options: ExpectedShortfallOptions = {},
): number {
	const finite = values.filter((v) => Number.isFinite(v));
	if (!finite.length) return 0;
	const tail = options.tail ?? "lower";
	const sorted = [...finite].sort((a, b) => (tail === "lower" ? a - b : b - a));
	const clampedAlpha = Number.isFinite(alpha)
		? Math.min(Math.max(alpha, 0), 0.999)
		: 0.95;
	const tailCount = Math.max(1, Math.ceil((1 - clampedAlpha) * sorted.length));
	const slice = sorted.slice(0, tailCount);
	return slice.reduce((sum, v) => sum + v, 0) / slice.length;
}

export type UnknownDomain =
	| {
			kind: "numeric";
			min: number;
			max: number;
			/** Optional midpoint/sample values to test in addition to endpoints (for non-monotonic rules). */
			samples?: number[];
	  }
	| {
			kind: "categorical";
			values: TermValue[];
	  };

export type UnknownSpec = {
	id: string;
	label: string;
	/** Plain-English question to ask if this unknown is decisive. */
	question: string;
	/** Optional boundary explanation shown beside the question. */
	boundaryHint?: string;
	/** Who can answer it (e.g. "counterparty", "HR", "insurer"). */
	party?: string;
	domain: UnknownDomain;
};

export type DispositionEvaluation = {
	/** Discrete decision state (e.g. "clean", "trap", "pass"). */
	disposition: string;
	/** Optional numeric metrics tracked for materiality thresholds and ranking. */
	metrics?: Record<string, number>;
};

export type CoupledGroupSpec = {
	id: string;
	label: string;
	variableIds: string[];
	/** Optional explanation when the group flips jointly even if no single member flips alone. */
	boundaryHint?: string;
};

export type FlipSensitivityOptions = {
	/** Minimum swing per named metric to mark an invariant unknown as "material". */
	metricThresholds?: Record<string, number>;
	/** Maximum number of ranked questions to return in `nextQuestions` (defaults to 3). */
	maxQuestions?: number;
	/** Optional coupled variable groups checked jointly across extreme corners to catch compound flips. */
	coupledGroups?: CoupledGroupSpec[];
	/** Cap on Cartesian combinations evaluated per coupled group (defaults to 256). */
	maxCoupledCombinations?: number;
};

export type VariableSensitivity = {
	id: string;
	label: string;
	question: string;
	boundaryHint?: string;
	party?: string;
	/** True when varying this single unknown crosses a disposition boundary. */
	flipsDisposition: boolean;
	/** True when this unknown participates in a coupled group that flips the disposition jointly. */
	flipsJointly: boolean;
	/** Distinct dispositions reached across the unknown's plausible domain. */
	dispositionsReached: string[];
	/** Value in the domain that first flipped the disposition away from baseline, if any. */
	flippingValue?: TermValue;
	/** Resulting disposition at `flippingValue`, if any. */
	flippedDisposition?: string;
	/** Max minus min observed for each finite numeric metric across the domain. */
	metricSwings: Record<string, number>;
	/** Whether this unknown is surfaced to ask next or collapsed under assumed defaults. */
	status: "decisive" | "material" | "invariant";
};

export type CoupledFlipResult = {
	groupId: string;
	label: string;
	variableIds: string[];
	boundaryHint?: string;
	flipsJointly: boolean;
	baselineDisposition: string;
	flippedDisposition?: string;
	flippedAssignment?: Record<string, TermValue>;
	metricSwings: Record<string, number>;
	/** True when the coupled group's Cartesian product exceeded `maxCoupledCombinations`. */
	truncated: boolean;
};

export type FlipSensitivityResult = {
	baseline: DispositionEvaluation;
	/** Ranked decisive (or material) questions to ask next, capped by `maxQuestions`. */
	nextQuestions: VariableSensitivity[];
	/** All evaluated unknowns that remain collapsed under assumed defaults. */
	collapsedDefaults: VariableSensitivity[];
	/** Full evaluation list in ranked order. */
	all: VariableSensitivity[];
	/** Coupled-group joint checks that crossed a disposition boundary. */
	coupledFlips: CoupledFlipResult[];
};

function domainPoints(domain: UnknownDomain): TermValue[] {
	if (domain.kind === "categorical") {
		return [...new Set(domain.values)];
	}
	const pts: number[] = [];
	if (Number.isFinite(domain.min)) pts.push(domain.min);
	if (Number.isFinite(domain.max)) pts.push(domain.max);
	if (domain.samples) {
		for (const s of domain.samples) {
			if (Number.isFinite(s)) pts.push(s);
		}
	} else if (
		Number.isFinite(domain.min) &&
		Number.isFinite(domain.max) &&
		domain.min !== domain.max
	) {
		pts.push((domain.min + domain.max) / 2);
	}
	return [...new Set(pts)];
}

/**
 * For coupled checks, numeric domains use [min, max] endpoints while unordered
 * categorical domains keep all unique values so middle categories are never dropped.
 */
function coupledPoints(domain: UnknownDomain): TermValue[] {
	if (domain.kind === "categorical") {
		return [...new Set(domain.values)];
	}
	return [...new Set([domain.min, domain.max].filter(Number.isFinite))];
}

function cartesian<T>(
	arrays: T[][],
	maxCombinations: number,
): { combos: T[][]; truncated: boolean } {
	let acc: T[][] = [[]];
	let truncated = false;
	for (const arr of arrays) {
		if (arr.length === 0) return { combos: [], truncated: false };
		const next: T[][] = [];
		for (const prefix of acc) {
			for (const item of arr) {
				if (next.length >= maxCombinations) {
					truncated = true;
					return { combos: next, truncated };
				}
				next.push([...prefix, item]);
			}
		}
		acc = next;
	}
	return { combos: acc, truncated };
}

type MetricBounds = Record<string, { min: number; max: number }>;

function initMetricBounds(metrics?: Record<string, number>): MetricBounds {
	const bounds: MetricBounds = {};
	if (!metrics) return bounds;
	for (const [k, v] of Object.entries(metrics)) {
		if (Number.isFinite(v)) {
			bounds[k] = { min: v, max: v };
		}
	}
	return bounds;
}

function updateMetricBounds(
	bounds: MetricBounds,
	metrics?: Record<string, number>,
): void {
	if (!metrics) return;
	for (const [k, v] of Object.entries(metrics)) {
		if (!Number.isFinite(v)) continue;
		const existing = bounds[k];
		if (!existing) {
			bounds[k] = { min: v, max: v };
		} else {
			if (v < existing.min) existing.min = v;
			if (v > existing.max) existing.max = v;
		}
	}
}

function finalizeMetricSwings(bounds: MetricBounds): Record<string, number> {
	const swings: Record<string, number> = {};
	for (const [k, b] of Object.entries(bounds)) {
		swings[k] = b.max - b.min;
	}
	return swings;
}

/**
 * Deterministic Value-of-Information (flip-sensitivity) engine.
 *
 * Evaluates each unanswered input across its plausible prior domain and
 * suppresses any unknown that cannot flip the disposition (and falls below
 * optional per-metric materiality thresholds). Also checks coupled groups
 * jointly so compound flips are not silently collapsed.
 */
export function evaluateFlipSensitivity<
	TState extends Record<string, TermValue>,
>(
	baselineState: TState,
	evaluate: (state: TState) => DispositionEvaluation,
	unknowns: UnknownSpec[],
	options: FlipSensitivityOptions = {},
): FlipSensitivityResult {
	const baseline = evaluate(baselineState);
	const metricThresholds = options.metricThresholds ?? {};
	const maxQuestions = options.maxQuestions ?? 3;
	const maxCoupledCombinations = Math.max(
		1,
		options.maxCoupledCombinations ?? 256,
	);

	const unknownById = new Map<string, UnknownSpec>();
	for (const u of unknowns) unknownById.set(u.id, u);

	const coupledFlips: CoupledFlipResult[] = [];
	const jointFlipMemberIds = new Set<string>();

	for (const group of options.coupledGroups ?? []) {
		const members = group.variableIds
			.map((id) => unknownById.get(id))
			.filter((u): u is UnknownSpec => u !== undefined);
		if (members.length < 2) continue;

		const { combos, truncated } = cartesian(
			members.map((m) => coupledPoints(m.domain)),
			maxCoupledCombinations,
		);
		let flippedDisposition: string | undefined;
		let flippedAssignment: Record<string, TermValue> | undefined;
		const bounds = initMetricBounds(baseline.metrics);

		for (const combo of combos) {
			const nextState = { ...baselineState } as Record<string, TermValue>;
			const assignment: Record<string, TermValue> = {};
			for (let i = 0; i < members.length; i++) {
				nextState[members[i].id] = combo[i];
				assignment[members[i].id] = combo[i];
			}
			const ev = evaluate(nextState as TState);
			updateMetricBounds(bounds, ev.metrics);
			if (ev.disposition !== baseline.disposition && !flippedDisposition) {
				flippedDisposition = ev.disposition;
				flippedAssignment = assignment;
			}
		}

		const flipsJointly = flippedDisposition !== undefined;
		if (flipsJointly) {
			for (const m of members) jointFlipMemberIds.add(m.id);
		}
		coupledFlips.push({
			groupId: group.id,
			label: group.label,
			variableIds: members.map((m) => m.id),
			...(group.boundaryHint ? { boundaryHint: group.boundaryHint } : {}),
			flipsJointly,
			baselineDisposition: baseline.disposition,
			...(flippedDisposition ? { flippedDisposition } : {}),
			...(flippedAssignment ? { flippedAssignment } : {}),
			metricSwings: finalizeMetricSwings(bounds),
			truncated,
		});
	}

	const evaluated: VariableSensitivity[] = unknowns.map((u) => {
		const pts = domainPoints(u.domain);
		const dispositions = new Set<string>([baseline.disposition]);
		let flippingValue: TermValue | undefined;
		let flippedDisposition: string | undefined;
		const bounds = initMetricBounds(baseline.metrics);

		for (const val of pts) {
			const nextState = { ...baselineState, [u.id]: val } as TState;
			const ev = evaluate(nextState);
			dispositions.add(ev.disposition);
			if (ev.disposition !== baseline.disposition && flippingValue === undefined) {
				flippingValue = val;
				flippedDisposition = ev.disposition;
			}
			updateMetricBounds(bounds, ev.metrics);
		}

		const flipsDisposition = flippingValue !== undefined;
		const flipsJointly = !flipsDisposition && jointFlipMemberIds.has(u.id);
		const metricSwings = finalizeMetricSwings(bounds);

		let isMaterial = false;
		for (const [k, threshold] of Object.entries(metricThresholds)) {
			if (
				Number.isFinite(threshold) &&
				(metricSwings[k] ?? 0) >= threshold
			) {
				isMaterial = true;
				break;
			}
		}

		const status: VariableSensitivity["status"] =
			flipsDisposition || flipsJointly
				? "decisive"
				: isMaterial
					? "material"
					: "invariant";

		return {
			id: u.id,
			label: u.label,
			question: u.question,
			...(u.boundaryHint ? { boundaryHint: u.boundaryHint } : {}),
			...(u.party ? { party: u.party } : {}),
			flipsDisposition,
			flipsJointly,
			dispositionsReached: [...dispositions],
			...(flippingValue !== undefined ? { flippingValue } : {}),
			...(flippedDisposition ? { flippedDisposition } : {}),
			metricSwings,
			status,
		};
	});

	const rankScore = (v: VariableSensitivity): number => {
		if (v.flipsDisposition) return 3;
		if (v.flipsJointly) return 2;
		if (v.status === "material") return 1;
		return 0;
	};

	const swingMagnitude = (v: VariableSensitivity): number => {
		const thresholdKeys = Object.entries(metricThresholds).filter(
			([, t]) => Number.isFinite(t) && t > 0,
		);
		if (thresholdKeys.length > 0) {
			let best = 0;
			for (const [k, t] of thresholdKeys) {
				best = Math.max(best, (v.metricSwings[k] ?? 0) / t);
			}
			return best;
		}
		let best = 0;
		for (const swing of Object.values(v.metricSwings)) {
			best = Math.max(best, swing);
		}
		return best;
	};

	const all = [...evaluated].sort(
		(a, b) =>
			rankScore(b) - rankScore(a) ||
			swingMagnitude(b) - swingMagnitude(a) ||
			a.id.localeCompare(b.id),
	);

	const actionable = all.filter((v) => v.status !== "invariant");
	const nextQuestions = actionable.slice(0, Math.max(0, maxQuestions));
	const nextIds = new Set(nextQuestions.map((q) => q.id));
	const collapsedDefaults = all.filter((v) => !nextIds.has(v.id));

	return {
		baseline,
		nextQuestions,
		collapsedDefaults,
		all,
		coupledFlips: coupledFlips.filter((c) => c.flipsJointly),
	};
}
