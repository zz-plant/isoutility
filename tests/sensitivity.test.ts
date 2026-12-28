import { describe, expect, test } from "bun:test";
import { evaluateFlipSensitivity, type UnknownSpec } from "../src/index.js";

describe("evaluateFlipSensitivity", () => {
	test("suppresses invariant unknowns and surfaces single-variable boundary flips", () => {
		type State = {
			jurisdiction: string;
			radius: number;
			multiSite: boolean;
			stipend: number;
			employerCoversExit: boolean;
		};

		const baseline: State = {
			jurisdiction: "void-state",
			radius: 15,
			multiSite: false,
			stipend: 3000,
			employerCoversExit: true,
		};

		const evaluate = (s: State) => {
			const restrictionTrap =
				s.jurisdiction !== "void-state" && (s.radius > 10 || s.multiSite);
			const exitTrap = !s.employerCoversExit;
			const disposition =
				restrictionTrap || exitTrap ? "asymmetric-trap" : "clean";
			return {
				disposition,
				metrics: {
					netCash: (s.employerCoversExit ? 0 : -85_000) + s.stipend,
					months: s.employerCoversExit ? 0 : 9.5,
				},
			};
		};

		const unknowns: UnknownSpec[] = [
			{
				id: "multiSite",
				label: "Restriction anchor",
				question: "Does the restriction apply to one site or all locations?",
				domain: { kind: "categorical", values: [false, true] },
			},
			{
				id: "stipend",
				label: "Annual stipend",
				question: "What is the annual stipend?",
				domain: { kind: "numeric", min: 2000, max: 5000 },
			},
			{
				id: "employerCoversExit",
				label: "Exit coverage payer",
				question: "Who pays exit coverage on without-cause termination?",
				boundaryHint: "Flips offer from clean to an exit trap.",
				domain: { kind: "categorical", values: [true, false] },
			},
		];

		const res = evaluateFlipSensitivity(baseline, evaluate, unknowns, {
			maxQuestions: 3,
		});

		expect(res.baseline.disposition).toBe("clean");
		expect(res.nextQuestions.length).toBe(1);
		expect(res.nextQuestions[0].id).toBe("employerCoversExit");
		expect(res.nextQuestions[0].flipsDisposition).toBe(true);
		expect(res.nextQuestions[0].metricSwings.netCash).toBe(85_000);
		expect(res.nextQuestions[0].metricSwings.months).toBe(9.5);

		const collapsedIds = res.collapsedDefaults.map((c) => c.id);
		expect(collapsedIds).toContain("multiSite");
		expect(collapsedIds).toContain("stipend");

		// Strictly deterministic (no clock fields)
		const res2 = evaluateFlipSensitivity(baseline, evaluate, unknowns, {
			maxQuestions: 3,
		});
		expect(res).toEqual(res2);
	});

	test("surfaces material unknowns when metricThresholds are crossed", () => {
		type State = { a: number; b: number };
		const res = evaluateFlipSensitivity<State>(
			{ a: 0, b: 0 },
			(s) => ({
				disposition: "ok",
				metrics: { cost: s.a + s.b },
			}),
			[
				{
					id: "a",
					label: "A",
					question: "What is A?",
					domain: { kind: "numeric", min: 0, max: 2000 },
				},
				{
					id: "b",
					label: "B",
					question: "What is B?",
					domain: { kind: "numeric", min: 0, max: 25_000 },
				},
			],
			{ metricThresholds: { cost: 10_000 } },
		);
		expect(res.nextQuestions.map((q) => q.id)).toEqual(["b"]);
		expect(res.nextQuestions[0].status).toBe("material");
		expect(res.collapsedDefaults.map((q) => q.id)).toEqual(["a"]);
	});

	test("detects coupled compound traps across numeric and middle categorical values", () => {
		type State = {
			costA: number;
			clauseMode: string;
		};

		const baseline: State = { costA: 0, clauseMode: "none" };
		const evaluate = (s: State) => {
			// Only the middle categorical value "cliff" combined with high costA flips disposition
			const extra = s.clauseMode === "cliff" ? 50_000 : 0;
			const total = s.costA + extra;
			return {
				disposition: total >= 90_000 ? "trap" : "manageable",
				metrics: { toll: total },
			};
		};

		const unknowns: UnknownSpec[] = [
			{
				id: "costA",
				label: "Cost A",
				question: "What is cost A?",
				domain: { kind: "numeric", min: 0, max: 60_000 },
			},
			{
				id: "clauseMode",
				label: "Clause mode",
				question: "Which repayment schedule applies?",
				domain: {
					kind: "categorical",
					values: ["none", "cliff", "prorated"],
				},
			},
		];

		const res = evaluateFlipSensitivity(baseline, evaluate, unknowns, {
			coupledGroups: [
				{
					id: "combined",
					label: "Combined toll",
					variableIds: ["costA", "clauseMode"],
				},
			],
		});

		expect(res.coupledFlips.length).toBe(1);
		expect(res.coupledFlips[0].flipsJointly).toBe(true);
		expect(res.coupledFlips[0].truncated).toBe(false);
		expect(res.coupledFlips[0].flippedAssignment).toEqual({
			costA: 60_000,
			clauseMode: "cliff",
		});
		expect(res.nextQuestions.length).toBe(2);
		expect(res.nextQuestions.every((q) => q.flipsJointly)).toBe(true);
	});

	test("reports truncated=true when coupled combinations exceed cap", () => {
		type State = { a: string; b: string };
		const res = evaluateFlipSensitivity<State>(
			{ a: "x0", b: "y0" },
			(s) => ({
				disposition: s.a === "x1" && s.b === "y1" ? "flip" : "base",
			}),
			[
				{
					id: "a",
					label: "A",
					question: "A?",
					domain: { kind: "categorical", values: ["x0", "x1", "x2"] },
				},
				{
					id: "b",
					label: "B",
					question: "B?",
					domain: { kind: "categorical", values: ["y0", "y1", "y2"] },
				},
			],
			{
				coupledGroups: [{ id: "g", label: "G", variableIds: ["a", "b"] }],
				maxCoupledCombinations: 5,
			},
		);
		expect(res.coupledFlips.length).toBe(1);
		expect(res.coupledFlips[0].truncated).toBe(true);
	});
});
