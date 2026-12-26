import { describe, expect, it } from "bun:test";
import {
	counselQuestions,
	effectiveHourlyRate,
	evaluateTermUtility,
	evaluateUtility,
	evaluateUtilityBreakdown,
	exitLiability,
	expectedShortfall,
	invertPiecewiseValue,
	isoUtilityBundles,
	mrsPrompt,
	normalizeWeights,
	piecewiseValue,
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

describe("negotiation core (backwards-compatible v0.1 baseline)", () => {
	it("normalizes and elicits weights", () => {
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
		expect(mrsPrompt("call nights", "1 fewer night per month")).toContain(
			"call nights",
		);
	});

	it("evaluates additive utility and finds iso-utility bundles", () => {
		const weights = normalizeWeights({ base: 0.5, signOn: 0.5 });
		const base = { id: "a", name: "A", terms: { base: 550, signOn: 30 } };
		const target = evaluateUtility(base, weights, valueFns);
		const candidates = [
			base,
			{ id: "b", name: "B", terms: { base: 530, signOn: 50 } },
			{ id: "c", name: "C", terms: { base: 580, signOn: 10 } },
		];
		const result = isoUtilityBundles(candidates, {
			weights,
			valueFns,
			targetUtility: target,
			tolerance: 0.08,
			constraints: [{ term: "base", max: 560 }],
		});
		expect(result.bundles.map((b) => b.id)).toContain("b");
		expect(result.bundles.every((b) => (b.terms.base as number) <= 560)).toBe(
			true,
		);
		expect(result.assumptions.join(" ")).toContain("not recommendations");
	});

	it("computes exit liability, CVaR and hourly rate", () => {
		const exit = exitLiability({
			tailPremium: 21000,
			tailMultiplier: 2,
			signingBonusOriginal: 60000,
			repaymentWindowMonths: 24,
			monthsRemaining: 6,
			unvestedMatch: 8400,
			offset: 35000,
		});
		expect(exit.total).toBe(65400);
		expect(exit.netAfterOffset).toBe(30400);
		expect(expectedShortfall([-10, -20, 5, 10], 0.5)).toBe(-15);
		expect(effectiveHourlyRate(300000, 2000)).toBe(150);
	});

	it("emits neutral counsel questions without advice words", () => {
		const questions = counselQuestions({
			current: {
				noticeDays: 120,
				tailPaidBy: "employee",
				noncompeteMiles: 15,
				noncompeteMonths: 24,
			},
			prospective: {
				daysUntilStart: 90,
				noseCoverage: false,
				cliffRepaymentMonths: 24,
				proratedRepayment: false,
			},
			law: { name: "Illinois", checked: "2026-12-18" },
		});
		expect(questions.map((q) => q.ruleId)).toEqual([
			"notice-vs-start",
			"tail-no-nose",
			"noncompete-overlap",
			"repayment-cliff",
		]);
		for (const q of questions) expect(q.text).not.toMatch(/should|recommend/i);
	});
});

describe("v0.2 valuation, MRS scaling, and inversion", () => {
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
		// Full swings: base $400k, signOn $40k, call $120k -> total $560k
		expect(weights.normalized.baseSalary).toBeCloseTo(400 / 560, 6);
		expect(weights.normalized.signingBonus).toBeCloseTo(40 / 560, 6);
		expect(weights.normalized.callNights).toBeCloseTo(120 / 560, 6);

		// Verify indifference: +$10,000 base exactly offsets +1 call night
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

describe("v0.2 iso-utility synthesis and downside bounds", () => {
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
		// Lowest-friction lever (signingBonus only) should appear first
		expect(result.bundles[0].terms.callNights).toBe(5);
		expect(result.bundles[0].terms.signingBonus as number).toBeGreaterThan(
			30000,
		);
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

describe("v0.2 liabilities and domain-agnostic counsel rules", () => {
	it("computes cliff clawbacks and supports non-medical exit costs", () => {
		const cliff = exitLiability({
			signingBonusOriginal: 60000,
			repaymentWindowMonths: 24,
			monthsRemaining: 1,
			repaymentSchedule: "cliff",
			additionalItems: [{ label: "Lease break fee", amount: 4500 }],
		});
		expect(cliff.total).toBe(64500);
		expect(cliff.items.some((i) => i.label.includes("tail"))).toBe(false);
		expect(cliff.items[0].label).toContain("Cliff");
	});

	it("filters non-finite inputs and supports upper-tail loss CVaR", () => {
		expect(
			expectedShortfall([Number.NaN, -50, -10, 20, Infinity], 0.5),
		).toBeCloseTo(-30, 9);
		expect(
			expectedShortfall([1000, 5000, 20000, 50000], 0.5, { tail: "upper" }),
		).toBeCloseTo(35000, 9);
	});

	it("uses neutral party labels, formats partial noncompetes, and supports new + custom rules", () => {
		const questions = counselQuestions({
			current: {
				tailPaidBy: "employee",
				noncompeteMonths: 18,
			},
			prospective: {
				noseCoverage: false,
				noticeDays: 90,
				employerNoticeDays: 30,
				clawbackOnWithoutCause: true,
				autoRenewNoticeDays: 60,
			},
			extraRules: [
				() => ({
					ruleId: "custom-ip",
					text: "Does the invention assignment clause carve out prior projects?",
					cites: ["prospective contract §8"],
				}),
			],
		});
		const byId = new Map(questions.map((q) => [q.ruleId, q]));
		expect(byId.get("tail-no-nose")?.text).toContain("the individual");
		expect(byId.get("tail-no-nose")?.text).not.toContain("physician");
		expect(byId.get("noncompete-overlap")?.text).toContain("18 months");
		expect(byId.get("noncompete-overlap")?.text).not.toContain("? miles");
		expect(byId.get("noncompete-overlap")?.text).not.toContain("? months");
		expect(byId.has("unilateral-notice")).toBe(true);
		expect(byId.has("without-cause-clawback")).toBe(true);
		expect(byId.has("auto-renew-window")).toBe(true);
		expect(byId.has("custom-ip")).toBe(true);
		for (const q of questions) expect(q.text).not.toMatch(/should|recommend/i);
	});
});
