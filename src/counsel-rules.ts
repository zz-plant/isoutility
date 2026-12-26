import type { CounselQuestion } from "./schema";

export type ContractTerms = {
	noticeDays?: number;
	daysUntilStart?: number;
	tailPaidBy?: "employee" | "employer" | "unknown";
	noseCoverage?: boolean;
	noncompeteMiles?: number;
	noncompeteMonths?: number;
	cliffRepaymentMonths?: number;
	proratedRepayment?: boolean;
};

export type CounselInput = {
	current: ContractTerms;
	prospective: ContractTerms;
	law?: { name?: string; checked?: string; summary?: string };
	cites?: { current?: string; prospective?: string };
};

/** Deterministic structural collisions -> neutral, page-cited questions. */
export function counselQuestions(input: CounselInput): CounselQuestion[] {
	const out: CounselQuestion[] = [];
	const c = input.current;
	const p = input.prospective;
	const currentCite = input.cites?.current ?? "current contract";
	const prospectiveCite = input.cites?.prospective ?? "prospective contract";

	if (
		typeof c.noticeDays === "number" &&
		typeof p.daysUntilStart === "number" &&
		c.noticeDays > p.daysUntilStart
	) {
		out.push({
			ruleId: "notice-vs-start",
			text: `The current contract requires ${c.noticeDays} days' notice, while the prospective start date is ${p.daysUntilStart} days away. What is the practical risk if the start date is not moved, and what options exist?`,
			cites: [currentCite, prospectiveCite],
		});
	}
	if (c.tailPaidBy === "employee" && p.noseCoverage === false) {
		out.push({
			ruleId: "tail-no-nose",
			text: `The current contract puts tail coverage on the physician, and the prospective contract does not include prior-acts (nose) coverage. What are common approaches to nose coverage or a tail offset here?`,
			cites: [currentCite, prospectiveCite],
		});
	}
	if ((c.noncompeteMiles ?? 0) > 0 || (c.noncompeteMonths ?? 0) > 0) {
		out.push({
			ruleId: "noncompete-overlap",
			text: `The current contract states a non-compete of ${c.noncompeteMonths ?? "?"} months and ${c.noncompeteMiles ?? "?"} miles. How does that scope interact with the prospective role and any geographic overlap?`,
			cites: [
				currentCite,
				prospectiveCite,
				...(input.law?.checked
					? [`state law checked ${input.law.checked}`]
					: []),
			],
		});
	}
	if (
		typeof p.cliffRepaymentMonths === "number" &&
		p.cliffRepaymentMonths > 0 &&
		p.proratedRepayment === false
	) {
		out.push({
			ruleId: "repayment-cliff",
			text: `The prospective contract uses a ${p.cliffRepaymentMonths}-month repayment cliff rather than monthly proration. What are the tradeoffs of monthly proration and a carve-out if the employer terminates without cause?`,
			cites: [prospectiveCite],
		});
	}
	return out;
}

/** Descriptive alias for callers using the README vocabulary. */
export const generateCounselQuestions = counselQuestions;
