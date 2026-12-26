import { describe, expect, it } from "bun:test";
import {
	counselQuestions,
	effectiveHourlyRate,
	evaluateUtility,
	exitLiability,
	expectedShortfall,
	isoUtilityBundles,
	normalizeWeights,
	swingWeights,
	weightsFromMrs,
} from "../src";

const valueFns = [
	{
		term: "base",
		direction: "higher-better" as const,
		points: [
			[500, 0],
			[600, 1],
		] as [number, number][],
	},
	{
		term: "signOn",
		direction: "higher-better" as const,
		points: [
			[0, 0],
			[60, 1],
		] as [number, number][],
	},
];

describe("negotiation core", () => {
	it("normalizes and elicits weights", () => {
		expect(normalizeWeights({ a: 3, b: 1 }).normalized).toEqual({
			a: 0.75,
			b: 0.25,
		});
		const swing = swingWeights("call", { base: 50, signOn: 25 });
		expect(swing.normalized.call).toBeCloseTo(100 / 175);
		const mrs = weightsFromMrs({ call: 60000 }, { call: 1 });
		expect(mrs.normalized.call).toBe(1);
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
