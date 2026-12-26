import type { CounselQuestion } from "./schema.js";

export type ContractTerms = {
	noticeDays?: number;
	employerNoticeDays?: number;
	daysUntilStart?: number;
	tailPaidBy?: "employee" | "employer" | "unknown";
	noseCoverage?: boolean;
	noncompeteMiles?: number;
	noncompeteMonths?: number;
	cliffRepaymentMonths?: number;
	proratedRepayment?: boolean;
	clawbackOnWithoutCause?: boolean;
	autoRenewNoticeDays?: number;
};

export type CounselRule = (input: CounselInput) => CounselQuestion | null;

export type CounselInput = {
	current: ContractTerms;
	prospective: ContractTerms;
	law?: { name?: string; checked?: string; summary?: string };
	cites?: { current?: string; prospective?: string };
	/** Neutral party label used in generated questions; defaults to "the individual". */
	partyLabel?: string;
	/** Optional consumer-supplied rules appended after built-in structural checks. */
	extraRules?: CounselRule[];
};

function formatNoncompeteScope(
	months: number | undefined,
	miles: number | undefined,
): string {
	const parts: string[] = [];
	if (typeof months === "number" && Number.isFinite(months) && months > 0) {
		parts.push(`${months} months`);
	}
	if (typeof miles === "number" && Number.isFinite(miles) && miles > 0) {
		parts.push(`${miles} miles`);
	}
	return parts.join(" and ");
}

/** Deterministic structural collisions -> neutral, page-cited questions. */
export function counselQuestions(input: CounselInput): CounselQuestion[] {
	const out: CounselQuestion[] = [];
	const c = input.current;
	const p = input.prospective;
	const currentCite = input.cites?.current ?? "current contract";
	const prospectiveCite = input.cites?.prospective ?? "prospective contract";
	const party = input.partyLabel?.trim() || "the individual";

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
			text: `The current contract puts tail coverage on ${party}, and the prospective contract does not include prior-acts (nose) coverage. What are common approaches to nose coverage or a tail offset here?`,
			cites: [currentCite, prospectiveCite],
		});
	}

	const noncompeteScope = formatNoncompeteScope(
		c.noncompeteMonths,
		c.noncompeteMiles,
	);
	if (noncompeteScope) {
		out.push({
			ruleId: "noncompete-overlap",
			text: `The current contract states a non-compete of ${noncompeteScope}. How does that scope interact with the prospective role and any geographic overlap?`,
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

	if (
		typeof p.noticeDays === "number" &&
		typeof p.employerNoticeDays === "number" &&
		p.noticeDays > p.employerNoticeDays
	) {
		out.push({
			ruleId: "unilateral-notice",
			text: `The prospective contract requires ${p.noticeDays} days' notice from ${party} but ${p.employerNoticeDays} days' notice from the institution. How is asymmetric notice typically handled, and what happens to pay or benefits during the notice window?`,
			cites: [prospectiveCite],
		});
	}

	if (p.clawbackOnWithoutCause === true) {
		out.push({
			ruleId: "without-cause-clawback",
			text: `The prospective contract applies repayment clawback even on termination without cause. What carve-outs are standard when termination is initiated by the institution without cause?`,
			cites: [prospectiveCite],
		});
	}

	if (
		typeof p.autoRenewNoticeDays === "number" &&
		Number.isFinite(p.autoRenewNoticeDays) &&
		p.autoRenewNoticeDays > 0
	) {
		out.push({
			ruleId: "auto-renew-window",
			text: `The prospective contract auto-renews unless notice is given at least ${p.autoRenewNoticeDays} days before the term ends. What happens if that window is missed, and how do notice-period and renewal dates interact?`,
			cites: [prospectiveCite],
		});
	}

	if (input.extraRules) {
		for (const rule of input.extraRules) {
			const result = rule(input);
			if (result) out.push(result);
		}
	}

	return out;
}

/** Descriptive alias for callers using the README vocabulary. */
export const generateCounselQuestions = counselQuestions;
