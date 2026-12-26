export type RepaymentSchedule = "prorated" | "cliff";

export type ExitLiabilityItem = {
	label: string;
	amount: number;
};

export type ExitLiabilityInput = {
	/** Optional mature claims-made annual premium (e.g. malpractice tail). */
	tailPremium?: number;
	/** Optional tail multiplier (e.g. 1.5 to 2.5). */
	tailMultiplier?: number;
	signingBonusOriginal?: number;
	repaymentWindowMonths?: number;
	monthsRemaining?: number;
	/** Prorated (default) charges bonus * remaining / window; cliff charges 100% while remaining > 0. */
	repaymentSchedule?: RepaymentSchedule;
	unvestedMatch?: number;
	bridgeCash?: number;
	/** Additional domain-specific exit costs (e.g. relocation clawback, lease break fee). */
	additionalItems?: ExitLiabilityItem[];
	offset?: number;
};

export type ExitLiabilityResult = {
	items: ExitLiabilityItem[];
	total: number;
	netAfterOffset: number;
};

const nonNeg = (n: number | undefined): number =>
	typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;

export function exitLiability(input: ExitLiabilityInput): ExitLiabilityResult {
	const hasTail =
		input.tailPremium !== undefined || input.tailMultiplier !== undefined;
	const tail = nonNeg(input.tailPremium) * nonNeg(input.tailMultiplier);
	const bonus = nonNeg(input.signingBonusOriginal);
	const window = nonNeg(input.repaymentWindowMonths);
	const remaining = Math.min(
		nonNeg(input.monthsRemaining),
		window || nonNeg(input.monthsRemaining),
	);
	const schedule: RepaymentSchedule = input.repaymentSchedule ?? "prorated";
	let clawback = 0;
	if (bonus > 0 && remaining > 0) {
		if (schedule === "cliff") {
			clawback = bonus;
		} else if (window > 0) {
			clawback = (bonus * remaining) / window;
		}
	}

	const items: ExitLiabilityItem[] = [];
	if (hasTail) {
		items.push({ label: "Estimated tail coverage", amount: tail });
	}
	items.push(
		{
			label:
				schedule === "cliff"
					? "Cliff signing-bonus repayment"
					: "Prorated signing-bonus repayment",
			amount: clawback,
		},
		{ label: "Unvested employer match", amount: nonNeg(input.unvestedMatch) },
		{ label: "Notice-period cash bridge", amount: nonNeg(input.bridgeCash) },
	);
	if (input.additionalItems) {
		for (const extra of input.additionalItems) {
			items.push({ label: extra.label, amount: nonNeg(extra.amount) });
		}
	}

	const total = items.reduce((sum, item) => sum + item.amount, 0);
	return {
		items,
		total,
		netAfterOffset: total - nonNeg(input.offset),
	};
}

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

/** Annual compensation divided by annual hours, rounded to cents. */
export function effectiveHourlyRate(
	annualComp: number,
	annualHours: number,
): number {
	if (
		!Number.isFinite(annualComp) ||
		!Number.isFinite(annualHours) ||
		annualHours <= 0
	) {
		return 0;
	}
	return Math.round((annualComp / annualHours) * 100) / 100;
}
