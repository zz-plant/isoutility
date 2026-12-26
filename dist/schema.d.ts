export type TermValue = number | boolean | string;
export type Bundle = {
    id: string;
    name: string;
    terms: Record<string, TermValue>;
};
export type WeightSet = {
    /** Raw reader-entered weights. */
    raw: Record<string, number>;
    /** Normalized to sum to 1; empty when raw has no positive weights. */
    normalized: Record<string, number>;
};
export type NumericValueFunction = {
    term: string;
    direction: "higher-better" | "lower-better";
    /** Piecewise points [x, score 0..1]. */
    points: [number, number][];
};
export type CategoricalValueFunction = {
    term: string;
    /** Explicit utility in [0, 1] keyed by String(termValue). */
    values: Record<string, number>;
};
export type ValueFunction = NumericValueFunction | CategoricalValueFunction;
export type UtilityBreakdown = {
    utility: number;
    contributions: Record<string, number>;
    missingTerms: string[];
    /** Sum of normalized weights whose terms were present and evaluable (0..1). */
    coverage: number;
};
export type Constraint = {
    term: string;
    min?: number;
    max?: number;
    allowed?: TermValue[];
};
export type Friction = "low" | "medium" | "high" | "very-high";
export type CounselQuestion = {
    ruleId: string;
    text: string;
    cites: string[];
};
