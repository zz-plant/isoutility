# isoutility

**Zero-dependency TypeScript primitives for additive valuation, preference elicitation, iso-utility synthesis, and flip-sensitivity analysis.**

Runs locally in the browser, Node, or Bun. Deterministic, JSON-serializable, and free of DOM, network, storage, clock, or domain-specific defaults.

## Modules

- **Valuation & inversion** (`src/utility.ts`): `normalizeWeights`, `piecewiseValue`, `evaluateTermUtility`, `invertPiecewiseValue`, `valueFunctionSpan`, `evaluateUtility`, `evaluateUtilityBreakdown`. Additive utility over piecewise-linear numeric and categorical/boolean terms, explicit missing-term coverage reporting, and exact piecewise inversion.
- **Preference elicitation** (`src/elicitation.ts`): `swingWeights`, `weightsFromMrs`. SWING and marginal-rate-of-substitution weight normalization with domain-span scaling (`valueFnsOrSpans`) so mixed-unit terms normalize consistently.
- **Iso-utility synthesis** (`src/iso-utility.ts`): `satisfiesConstraints`, `isoUtilityBundles`, `synthesizeIsoUtilityBundles`. Filters candidate bundles or analytically inverts numeric and categorical value functions against hard constraints, friction maps, step sizes, and optional downside bounds (`downsideBound`).
- **Sensitivity & tail risk** (`src/sensitivity.ts`): `evaluateFlipSensitivity`, `expectedShortfall`. Deterministic value-of-information checks (single-variable and coupled-group disposition flips with generic metric swings) and lower/upper-tail expected shortfall (CVaR).

## Use

```ts
import {
	swingWeights,
	weightsFromMrs,
	evaluateUtility,
	synthesizeIsoUtilityBundles,
	evaluateFlipSensitivity,
	expectedShortfall,
} from "isoutility";
```

Domain adapters (benchmarks, statutory datasets, contract-specific rules, UI copy, and UPL disclaimers) belong in the consuming product, not in this package.
