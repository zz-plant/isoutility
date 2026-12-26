export type ExitLiabilityInput = {
	/** Mature claims-made annual premium. */
	tailPremium: number;
	/** Tail multiplier (e.g. 1.5 to 2.5). */
	tailMultiplier: number;
	signingBonusOriginal?: number;
	repaymentWindowMonths?: number;
	monthsRemaining?: number;
	unvestedMatch?: number;
	bridgeCash?: number;
	offset?: number;
};

export type ExitLiabilityResult = {
	items: { label: string; amount: number }[];
	total: number;
	netAfterOffset: number;
};

const nonNeg = (n: number | undefined) =>
	typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;

export function exitLiability(input: ExitLiabilityInput): ExitLiabilityResult {
	const tail = nonNeg(input.tailPremium) * nonNeg(input.tailMultiplier);
	const bonus = nonNeg(input.signingBonusOriginal);
	const window = nonNeg(input.repaymentWindowMonths);
	const remaining = Math.min(
		nonNeg(input.monthsRemaining),
		window || nonNeg(input.monthsRemaining),
	);
	const clawback = bonus > 0 && window > 0 ? (bonus * remaining) / window : 0;
	const items = [
		{ label: "Estimated tail coverage", amount: tail },
		{ label: "Prorated signing-bonus repayment", amount: clawback },
		{ label: "Unvested employer match", amount: nonNeg(input.unvestedMatch) },
		{ label: "Notice-period cash bridge", amount: nonNeg(input.bridgeCash) },
	];
	const total = items.reduce((sum, item) => sum + item.amount, 0);
	return {
		items,
		total,
		netAfterOffset: total - nonNeg(input.offset),
	};
}

/** Mean of the worst (1-alpha) share of outcomes; alpha in (0,1). */
export function expectedShortfall(values: number[], alpha = 0.95): number {
	if (!values.length) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const tailCount = Math.max(
		1,
		Math.ceil((1 - Math.min(Math.max(alpha, 0), 0.999)) * sorted.length),
	);
	const tail = sorted.slice(0, tailCount);
	return tail.reduce((sum, v) => sum + v, 0) / tail.length;
}

/** Annual compensation divided by annual hours, rounded to cents. */
export function effectiveHourlyRate(
	annualComp: number,
	annualHours: number,
): number {
	if (
		!Number.isFinite(annualComp) ||
		!Number.isFinite(annualHours) ||
		annualHours <= 0
	)
		return 0;
	return Math.round((annualComp / annualHours) * 100) / 100;
}
