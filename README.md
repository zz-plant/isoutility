# isoutility

**Zero-dependency TypeScript primitives for asymmetric negotiation, personal valuation, and iso-utility counteroffer synthesis.**

Most negotiation software is built for enterprise legal ops or academic multi-agent tournaments. `isoutility` is built for the other side of the table: an individual negotiating a high-stakes contract (employment, fellowship, lease, consulting) against a repeat-player institution.

It runs 100% locally in the browser, Node, or Bun, requires no LLM, and makes no legal judgments.

## Why this exists

When an individual negotiates with an institution, standard bargaining breaks down across three asymmetries:

1. **Salience asymmetry:** Headline numbers (base salary, sign-on bonus) are prominent; contingent and deferred liabilities (clawbacks, tail coverage, unilateral notice waivers, restrictive covenants) are buried in prose.
2. **Risk-bearing asymmetry:** The institution is risk-neutral across hundreds of contracts. The individual is undiversified and deeply exposed to left-tail downside.
3. **Principal-agent friction:** You are rarely negotiating with the institution's balance sheet. You are negotiating with an agent constrained by internal pay bands, precedent rules, and approval committees.

`isoutility` turns qualitative contract terms and personal preferences into auditable math, letting you **bound downside risk first** and **generate band-compliant counteroffer bundles** that sit on your personal indifference curve.

## Core primitives

- **Valuation & inversion** (`normalizeWeights`, `piecewiseValue`, `evaluateTermUtility`, `invertPiecewiseValue`, `evaluateUtility`, `evaluateUtilityBreakdown`): additive utility over numeric piecewise-linear and categorical/boolean terms, explicit missing-term coverage reporting, and exact inverse lookup.
- **MRS & SWING preference elicitation** (`swingWeights`, `mrsPrompt`, `weightsFromMrs`): concrete tradeoff prompts and personal weights with domain-span scaling (`valueFnsOrSpans`) so mixed-unit terms (dollars vs. call nights) normalize consistently.
- **Iso-utility counteroffer synthesis** (`isoUtilityBundles`, `synthesizeIsoUtilityBundles`): filters candidate bundles or analytically inverts piecewise value functions against constraints, friction maps, step sizes, and optional downside bounds (`downsideBound`) to produce equal-utility alternatives, never a recommendation.
- **Clause-to-cashflow & exit liability** (`exitLiability`, `expectedShortfall`, `effectiveHourlyRate`): prorated and cliff clawbacks, optional tail coverage, arbitrary domain exit costs, notice-period bridge, lower/upper-tail CVaR, and effective hourly rate.
- **Deterministic counsel-prep engine** (`counselQuestions`): compares structured contracts and optional dated law facts to emit neutral, page-cited questions for a human attorney, with configurable `partyLabel` and `extraRules`; no enforceability conclusions and no drafted redlines.

## Install

```bash
npm install isoutility
```

## Use

```ts
import {
	swingWeights,
	weightsFromMrs,
	evaluateUtility,
	synthesizeIsoUtilityBundles,
	exitLiability,
	counselQuestions,
} from "isoutility";
```

Money values are plain numbers in one currency; inputs and outputs are JSON-serializable; there are no DOM, network, storage, clock, or hidden-default dependencies.

Domain adapters (benchmarks, statutory datasets, wRVU math, UPL wording) belong in the consuming product, not in this package.
