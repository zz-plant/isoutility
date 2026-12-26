const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
export function isNumericValueFunction(fn) {
    return "points" in fn;
}
export function isCategoricalValueFunction(fn) {
    return "values" in fn;
}
/** Normalize non-negative weights; ignores non-positive and non-finite values. */
export function normalizeWeights(raw) {
    const clean = {};
    let sum = 0;
    for (const [term, value] of Object.entries(raw)) {
        if (Number.isFinite(value) && value > 0) {
            clean[term] = value;
            sum += value;
        }
    }
    const normalized = {};
    if (sum > 0) {
        for (const [term, value] of Object.entries(clean)) {
            normalized[term] = value / sum;
        }
    }
    return { raw: clean, normalized };
}
function normalizedSortedPoints(fn) {
    const finite = fn.points.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
    if (finite.length <= 1) {
        return finite.map(([x, y]) => [x, clamp01(y)]);
    }
    let alreadySorted = true;
    for (let i = 1; i < finite.length; i++) {
        if (finite[i][0] < finite[i - 1][0]) {
            alreadySorted = false;
            break;
        }
    }
    const ordered = alreadySorted
        ? finite
        : [...finite].sort((a, b) => a[0] - b[0]);
    return ordered.map(([x, y]) => [x, clamp01(y)]);
}
/**
 * Returns [x, orientedUtility] points where y already reflects `fn.direction`.
 * Supports both legacy ascending points with `lower-better` (e.g. [[0,0],[12,1]])
 * and direct utility-encoded points (e.g. [[0,1],[12,0]]) without double-inverting.
 */
function orientedPoints(fn) {
    const pts = normalizedSortedPoints(fn);
    if (pts.length === 0)
        return pts;
    const firstY = pts[0][1];
    const lastY = pts[pts.length - 1][1];
    const shouldInvert = fn.direction === "lower-better" && firstY <= lastY;
    if (!shouldInvert)
        return pts;
    return pts.map(([x, y]) => [x, clamp01(1 - y)]);
}
/** Piecewise-linear raw score in [0, 1], clamped at the ends. */
export function piecewiseValue(fn, value) {
    if (!Number.isFinite(value))
        return 0;
    const points = normalizedSortedPoints(fn);
    if (!points.length)
        return 0;
    if (value <= points[0][0])
        return points[0][1];
    const last = points[points.length - 1];
    if (value >= last[0])
        return last[1];
    for (let i = 1; i < points.length; i++) {
        const [x1, y1] = points[i];
        const [x0, y0] = points[i - 1];
        if (value <= x1) {
            const t = x1 === x0 ? 0 : (value - x0) / (x1 - x0);
            return y0 + t * (y1 - y0);
        }
    }
    return last[1];
}
/** Oriented term utility in [0, 1] for a numeric or categorical ValueFunction. */
export function evaluateTermUtility(fn, value) {
    if (isCategoricalValueFunction(fn)) {
        const key = String(value);
        const mapped = fn.values[key];
        return typeof mapped === "number" && Number.isFinite(mapped)
            ? clamp01(mapped)
            : null;
    }
    if (typeof value !== "number" || !Number.isFinite(value))
        return null;
    const pts = orientedPoints(fn);
    if (!pts.length)
        return null;
    if (value <= pts[0][0])
        return pts[0][1];
    const last = pts[pts.length - 1];
    if (value >= last[0])
        return last[1];
    for (let i = 1; i < pts.length; i++) {
        const [x1, y1] = pts[i];
        const [x0, y0] = pts[i - 1];
        if (value <= x1) {
            const t = x1 === x0 ? 0 : (value - x0) / (x1 - x0);
            return y0 + t * (y1 - y0);
        }
    }
    return last[1];
}
/**
 * Invert a numeric ValueFunction: given a target oriented utility in [0, 1],
 * returns the x value that achieves that utility, or null if unreachable.
 */
export function invertPiecewiseValue(fn, targetUtility) {
    if (!Number.isFinite(targetUtility))
        return null;
    const pts = orientedPoints(fn);
    if (pts.length === 0)
        return null;
    if (pts.length === 1) {
        return Math.abs(pts[0][1] - targetUtility) <= 1e-9 ? pts[0][0] : null;
    }
    const eps = 1e-9;
    for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        const lo = Math.min(y0, y1) - eps;
        const hi = Math.max(y0, y1) + eps;
        if (targetUtility >= lo && targetUtility <= hi) {
            if (Math.abs(y1 - y0) <= eps) {
                return (x0 + x1) / 2;
            }
            const t = clamp01((targetUtility - y0) / (y1 - y0));
            return x0 + t * (x1 - x0);
        }
    }
    return null;
}
/** Domain span (maxX - minX) of a numeric value function, or 1 for categorical. */
export function valueFunctionSpan(fn) {
    if (isCategoricalValueFunction(fn))
        return 1;
    const pts = normalizedSortedPoints(fn);
    if (pts.length < 2)
        return 1;
    const span = pts[pts.length - 1][0] - pts[0][0];
    return span > 0 ? span : 1;
}
/** Detailed additive utility breakdown, including missing weighted terms and coverage. */
export function evaluateUtilityBreakdown(bundle, weights, valueFns) {
    let utility = 0;
    let coverage = 0;
    const contributions = {};
    const missingTerms = [];
    const fnByTerm = new Map();
    for (const fn of valueFns)
        fnByTerm.set(fn.term, fn);
    for (const [term, w] of Object.entries(weights.normalized)) {
        if (!Number.isFinite(w) || w <= 0)
            continue;
        const fn = fnByTerm.get(term);
        const rawValue = bundle.terms[term];
        if (!fn || rawValue === undefined) {
            missingTerms.push(term);
            continue;
        }
        const u = evaluateTermUtility(fn, rawValue);
        if (u === null) {
            missingTerms.push(term);
            continue;
        }
        const contrib = w * u;
        contributions[term] = contrib;
        utility += contrib;
        coverage += w;
    }
    return { utility, contributions, missingTerms, coverage };
}
/** Additive utility under the reader's normalized weights. */
export function evaluateUtility(bundle, weights, valueFns) {
    return evaluateUtilityBreakdown(bundle, weights, valueFns).utility;
}
//# sourceMappingURL=utility.js.map