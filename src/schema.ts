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

export type ValueFunction = {
	term: string;
	direction: "higher-better" | "lower-better";
	/** Piecewise points [x, utility 0..1], sorted by x. */
	points: [number, number][];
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
