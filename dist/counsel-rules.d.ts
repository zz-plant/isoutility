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
    law?: {
        name?: string;
        checked?: string;
        summary?: string;
    };
    cites?: {
        current?: string;
        prospective?: string;
    };
    /** Neutral party label used in generated questions; defaults to "the individual". */
    partyLabel?: string;
    /** Optional consumer-supplied rules appended after built-in structural checks. */
    extraRules?: CounselRule[];
};
/** Deterministic structural collisions -> neutral, page-cited questions. */
export declare function counselQuestions(input: CounselInput): CounselQuestion[];
/** Descriptive alias for callers using the README vocabulary. */
export declare const generateCounselQuestions: typeof counselQuestions;
