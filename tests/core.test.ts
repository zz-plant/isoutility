import { describe, expect, it } from "bun:test";
import {
	evaluateTermUtility,
	evaluateUtility,
	evaluateUtilityBreakdown,
	expectedShortfall,
	invertPiecewiseValue,
	isoUtilityBundles,
	normalizeWeights,
	piecewiseValue,
	satisfiesConstraints,
	swingWeights,
	synthesizeIsoUtilityBundles,
	type ValueFunction,
	weightsFromMrs,
} from "../src/index.js";

const valueFns: ValueFunction[] = [
	{
		term: "base",
		direction: "higher-better",
		points: [
			[500, 0],
			[600, 1],
		],
	},
	{
		term: "signOn",
		direction: "higher-better",
		points: [
			[0, 0],
			[60, 1],
		],
	},
];

describe("valuation, MRS scaling, and inversion", () => {
	it("normalizes and elicits SWING and MRS weights", () => {
		expect(normalizeWeights({ a: 3, b: 1 }).normalized).toEqual({
			a: 0.75,
			b: 0.25,
		});
		expect(
			normalizeWeights({ a: Number.NaN, b: -5, c: 0, d: Infinity }).normalized,
		).toEqual({});
		const swing = swingWeights("call", { base: 50, signOn: 25 });
		expect(swing.normalized.call).toBeCloseTo(100 / 175);
		const mrs = weightsFromMrs({ call: 60000 }, { call: 1 });
		expect(mrs.normalized.call).toBe(1);
	});

	it("scales MRS weights by domain span across mixed units", () => {
		const mixedFns: ValueFunction[] = [
			{
				term: "baseSalary",
				direction: "higher-better",
				points: [
					[200000, 0],
					[600000, 1],
				],
			},
			{
				term: "signingBonus",
				direction: "higher-better",
				points: [
					[0, 0],
					[80000, 1],
				],
			},
			{
				term: "callNights",
				direction: "lower-better",
				points: [
					[0, 0],
					[12, 1],
				],
			},
		];
		// $1 base = $1 base; $1 sign-on = $0.50 base; 1 call night = $10,000 base
		const weights = weightsFromMrs(
			{ baseSalary: 1, signingBonus: 0.5, callNights: 10000 },
			{ baseSalary: 1, signingBonus: 1, callNights: 1 },
			mixedFns,
		);
		expect(weights.normalized.baseSalary).toBeCloseTo(400 / 560, 6);
		expect(weights.normalized.signingBonus).toBeCloseTo(40 / 560, 6);
		expect(weights.normalized.callNights).toBeCloseTo(120 / 560, 6);

		const offer1 = {
			id: "o1",
			name: "Offer 1",
			terms: { baseSalary: 300000, signingBonus: 20000, callNights: 5 },
		};
		const offer2 = {
			id: "o2",
			name: "Offer 2",
			terms: { baseSalary: 310000, signingBonus: 20000, callNights: 6 },
		};
		expect(evaluateUtility(offer1, weights, mixedFns)).toBeCloseTo(
			evaluateUtility(offer2, weights, mixedFns),
			9,
		);
	});

	it("handles both legacy ascending and direct descending lower-better points without double-inverting", () => {
		const legacy = {
			term: "callNights",
			direction: "lower-better" as const,
			points: [
				[0, 0],
				[12, 1],
			] as [number, number][],
		};
		const direct = {
			term: "callNights",
			direction: "lower-better" as const,
			points: [
				[0, 1],
				[12, 0],
			] as [number, number][],
		};
		expect(evaluateTermUtility(legacy, 0)).toBe(1);
		expect(evaluateTermUtility(legacy, 12)).toBe(0);
		expect(evaluateTermUtility(direct, 0)).toBe(1);
		expect(evaluateTermUtility(direct, 12)).toBe(0);
		expect(evaluateTermUtility(legacy, 3)).toBeCloseTo(0.75, 9);
		expect(evaluateTermUtility(direct, 3)).toBeCloseTo(0.75, 9);
		expect(piecewiseValue(legacy, 6)).toBeCloseTo(0.5, 9);
	});

	it("evaluates categorical/boolean terms and reports missing-term coverage", () => {
		const fns: ValueFunction[] = [
			...valueFns,
			{ term: "proratedRepayment", values: { true: 1, false: 0 } },
		];
		const weights = normalizeWeights({
			base: 50,
			signOn: 30,
			proratedRepayment: 20,
		});
		const full = evaluateUtilityBreakdown(
			{
				id: "full",
				name: "Full",
				terms: { base: 550, signOn: 30, proratedRepayment: true },
			},
			weights,
			fns,
		);
		expect(full.missingTerms).toEqual([]);
		expect(full.coverage).toBeCloseTo(1, 9);
		expect(full.contributions.proratedRepayment).toBeCloseTo(0.2, 9);

		const partial = evaluateUtilityBreakdown(
			{ id: "p", name: "Partial", terms: { base: 550 } },
			weights,
			fns,
		);
		expect(partial.missingTerms).toEqual(["signOn", "proratedRepayment"]);
		expect(partial.coverage).toBeCloseTo(0.5, 9);
	});

	it("inverts piecewise value functions accurately including multi-segment curves", () => {
		const concave = {
			term: "base",
			direction: "higher-better" as const,
			points: [
				[200, 0],
				[300, 0.7],
				[500, 1],
			] as [number, number][],
		};
		const x = invertPiecewiseValue(concave, 0.85);
		expect(x).toBeCloseTo(400, 6);
		expect(evaluateTermUtility(concave, x!)).toBeCloseTo(0.85, 6);
		expect(invertPiecewiseValue(concave, 1.5)).toBeNull();
	});
});

describe("iso-utility filtering, constraints, and synthesis", () => {
	const offerFns: ValueFunction[] = [
		{
			term: "baseSalary",
			direction: "higher-better",
			points: [
				[200000, 0],
				[600000, 1],
			],
		},
		{
			term: "signingBonus",
			direction: "higher-better",
			points: [
				[0, 0],
				[80000, 1],
			],
		},
		{
			term: "callNights",
			direction: "lower-better",
			points: [
				[0, 0],
				[12, 1],
			],
		},
	];
	const weights = normalizeWeights({
		baseSalary: 60,
		signingBonus: 25,
		callNights: 15,
	});

	it("rejects bundles missing a constrained term", () => {
		const bundle = { id: "missing", name: "Missing", terms: { signOn: 30 } };
		expect(
			satisfiesConstraints(bundle, [{ term: "base", max: 560 }]),
		).toBe(false);
	});

	it("evaluates additive utility and filters iso-utility candidates", () => {
		const w = normalizeWeights({ base: 0.5, signOn: 0.5 });
		const base = { id: "a", name: "A", terms: { base: 550, signOn: 30 } };
		const target = evaluateUtility(base, w, valueFns);
		const candidates = [
			base,
			{ id: "b", name: "B", terms: { base: 530, signOn: 50 } },
			{ id: "c", name: "C", terms: { base: 580, signOn: 10 } },
		];
		const result = isoUtilityBundles(candidates, {
			weights: w,
			valueFns,
			targetUtility: target,
			tolerance: 0.08,
			constraints: [{ term: "base", max: 560 }],
		});
		expect(result.bundles.map((b) => b.id)).toContain("b");
		expect(result.bundles.every((b) => (b.terms.base as number) <= 560)).toBe(
			true,
		);
	});

	it("synthesizes band-compliant counteroffers when a term is capped", () => {
		const base = {
			id: "offer-a",
			name: "Offer A",
			terms: { baseSalary: 285000, signingBonus: 30000, callNights: 5 },
		};
		const baseU = evaluateUtility(base, weights, offerFns);
		const result = synthesizeIsoUtilityBundles(base, {
			weights,
			valueFns: offerFns,
			constraints: [
				{ term: "baseSalary", max: 270000 },
				{ term: "signingBonus", max: 80000 },
				{ term: "callNights", min: 0, max: 12 },
			],
			friction: {
				baseSalary: "very-high",
				signingBonus: "low",
				callNights: "medium",
			},
			stepSizes: { signingBonus: 1000, callNights: 1 },
			tolerance: 0.01,
			maxResults: 5,
		});

		expect(result.bundles.length).toBeGreaterThan(0);
		for (const entry of result.evaluated) {
			expect(entry.bundle.terms.baseSalary as number).toBeLessThanOrEqual(
				270000,
			);
			expect(Math.abs(entry.utility - baseU)).toBeLessThanOrEqual(0.01);
		}
		expect(result.bundles[0].terms.callNights).toBe(5);
		expect(result.bundles[0].terms.signingBonus as number).toBeGreaterThan(
			30000,
		);
	});

	it("synthesizes bundles using categorical levers and categorical+numeric blends", () => {
		const mixedFns: ValueFunction[] = [
			{
				term: "baseSalary",
				direction: "higher-better",
				points: [
					[200000, 0],
					[400000, 1],
				],
			},
			{
				term: "signingBonus",
				direction: "higher-better",
				points: [
					[0, 0],
					[50000, 1],
				],
			},
			{
				term: "remoteAllowed",
				values: { true: 1, false: 0 },
			},
		];
		const w = normalizeWeights({
			baseSalary: 60,
			signingBonus: 25,
			remoteAllowed: 15,
		});
		const base = {
			id: "base",
			name: "Base",
			terms: { baseSalary: 320000, signingBonus: 10000, remoteAllowed: false },
		};
		const baseU = evaluateUtility(base, w, mixedFns);
		const result = synthesizeIsoUtilityBundles(base, {
			weights: w,
			valueFns: mixedFns,
			constraints: [{ term: "baseSalary", max: 270000 }],
			friction: {
				baseSalary: "very-high",
				remoteAllowed: "low",
				signingBonus: "medium",
			},
			stepSizes: { signingBonus: 1000 },
			tolerance: 0.01,
		});

		expect(result.bundles.length).toBeGreaterThan(0);
		expect(result.bundles.some((b) => b.terms.remoteAllowed === true)).toBe(
			true,
		);
		for (const entry of result.evaluated) {
			expect(Math.abs(entry.utility - baseU)).toBeLessThanOrEqual(0.01);
		}
	});

	it("checks adjacent step ticks so coarse rounding does not drop valid solutions", () => {
		const fns: ValueFunction[] = [
			{
				term: "salary",
				direction: "higher-better",
				points: [
					[100000, 0],
					[200000, 1],
				],
			},
			{
				term: "bonus",
				direction: "higher-better",
				points: [
					[0, 0],
					[20000, 1],
				],
			},
		];
		const w = normalizeWeights({ salary: 50, bonus: 50 });
		const base = {
			id: "b",
			name: "B",
			terms: { salary: 150000, bonus: 5000 },
		};
		// Capping salary at 140000 drops utility by 0.05; bonus needs +2000 (to 7000).
		// With stepSize 5000, round(7000/5000)*5000 = 5000 (utility gap 0.05),
		// while ceil(7000/5000)*5000 = 10000 (utility gap 0.075); test tight tolerance
		// around a 5000 tick where floor hits exact target.
		const target = evaluateUtility(
			{ id: "t", name: "T", terms: { salary: 140000, bonus: 10000 } },
			w,
			fns,
		);
		const result = synthesizeIsoUtilityBundles(base, {
			weights: w,
			valueFns: fns,
			constraints: [{ term: "salary", max: 140000 }],
			stepSizes: { bonus: 5000 },
			targetUtility: target - 0.001, // rawX slightly below 10000
			tolerance: 0.005,
		});
		expect(result.bundles.some((b) => b.terms.bonus === 10000)).toBe(true);
	});

	it("enforces downside bounds before iso-utility matching", () => {
		const base = {
			id: "base",
			name: "Base",
			terms: { baseSalary: 280000, signingBonus: 30000, callNights: 5 },
		};
		const result = synthesizeIsoUtilityBundles(base, {
			weights,
			valueFns: offerFns,
			constraints: [{ term: "baseSalary", max: 265000 }],
			downsideBound: (b) => (b.terms.signingBonus as number) <= 45000,
			tolerance: 0.01,
		});
		expect(result.bundles.length).toBeGreaterThan(0);
		for (const b of result.bundles) {
			expect(b.terms.signingBonus as number).toBeLessThanOrEqual(45000);
		}
	});
});

describe("expectedShortfall", () => {
	it("computes lower and upper tail CVaR and filters non-finite values", () => {
		expect(expectedShortfall([-10, -20, 5, 10], 0.5)).toBe(-15);
		expect(
			expectedShortfall([Number.NaN, -50, -10, 20, Infinity], 0.5),
		).toBeCloseTo(-30, 9);
		expect(
			expectedShortfall([1000, 5000, 20000, 50000], 0.5, { tail: "upper" }),
		).toBeCloseTo(35000, 9);
	});
});
