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
export declare function exitLiability(input: ExitLiabilityInput): ExitLiabilityResult;
export type ExpectedShortfallOptions = {
    /**
     * "lower" (default): average the worst (1 - alpha) lowest outcomes (payoffs / net cash).
     * "upper": average the worst (1 - alpha) highest outcomes (losses / liabilities).
     */
    tail?: "lower" | "upper";
};
/** Mean of the worst (1-alpha) share of finite outcomes; alpha in [0, 1). */
export declare function expectedShortfall(values: number[], alpha?: number, options?: ExpectedShortfallOptions): number;
/** Annual compensation divided by annual hours, rounded to cents. */
export declare function effectiveHourlyRate(annualComp: number, annualHours: number): number;
