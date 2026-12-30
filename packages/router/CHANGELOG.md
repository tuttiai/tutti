# @tuttiai/router

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 3742fbc: Fix two concurrency bugs. The Gemini provider used the function name as the tool-call id, so two parallel calls to one function shared an id and their results could be matched to the wrong call; each call now gets a unique id, and the function name Gemini needs on a `functionResponse` is recovered from the matching `tool_use` in the history. The router kept its decision on the instance, so concurrent calls could read each other's; `SmartProvider` now also records each call's decision against the request object (read with the new `getDecisionFor(request)`), and the runner prices and attributes `model: 'auto'` calls from it. `getLastDecision()` is unchanged and documented as the most recent decision of any call.
- 358e699: Harden `SmartProvider`: a throwing `on_decision` or `on_fallback` hook no longer fails or reroutes the call, a caller that has aborted no longer triggers a fallback call, a model id matching an `Object.prototype` key no longer yields a `NaN` cost estimate, and an unusable config (unknown tier name, empty model id, negative pricing, negative or non-finite `max_cost_per_run_usd`) now fails at construction with a message naming the field.
- 58667fb: A fallback tier on the same provider is no longer tried after an authentication or bad-request failure, a failed LLM classifier call routes to the medium tier instead of failing the request, and a missing `large` tier resolves to the strongest tier below it rather than the first one listed.
- Updated dependencies [6302f76]
- Updated dependencies [d580ea4]
- Updated dependencies [f8075cd]
- Updated dependencies [5e2117f]
- Updated dependencies [d525b18]
- Updated dependencies [53efbb1]
- Updated dependencies [2fe1329]
- Updated dependencies [db014e3]
- Updated dependencies [c344e1d]
- Updated dependencies [c53b001]
- Updated dependencies [4b78f58]
- Updated dependencies [e362198]
- Updated dependencies [0b17d2c]
- Updated dependencies [447d51f]
- Updated dependencies [8e0bf11]
- Updated dependencies [f57bcd3]
- Updated dependencies [9cb8f78]
- Updated dependencies [189adbc]
- Updated dependencies [d38d2a4]
- Updated dependencies [6ce0c27]
- Updated dependencies [f379ff5]
- Updated dependencies [4e0f026]
- Updated dependencies [f5a6444]
- Updated dependencies [e71d3e6]
- Updated dependencies [3d8ebd5]
- Updated dependencies [f540f74]
- Updated dependencies [1e20f24]
- Updated dependencies [92e67da]
- Updated dependencies [ab88934]
- Updated dependencies [d6665c9]
- Updated dependencies [b08516e]
- Updated dependencies [84c9ff8]
- Updated dependencies [1534984]
- Updated dependencies [426d5f3]
- Updated dependencies [e508933]
- Updated dependencies [afdc72f]
- Updated dependencies [3742fbc]
- Updated dependencies [d0b8231]
- Updated dependencies [b0d5da7]
- Updated dependencies [a7cd6e7]
- Updated dependencies [a618807]
- Updated dependencies [fe1515b]
- Updated dependencies [7286f64]
- Updated dependencies [ae8784e]
- Updated dependencies [58dc3f5]
- Updated dependencies [d9b6c92]
  - @tuttiai/core@0.24.0
  - @tuttiai/types@0.14.0

## 0.1.0

### Minor Changes

- Initial release — `@tuttiai/router` v0.1.0 ships the smart-routing surface used by Tutti's v0.23.0 release:
  - Public types: `Classifier`, `ClassifierContext`, `ClassifierStrategy`, `ModelTier`, `RoutingDecision`, `RoutingPolicy`, `SmartProviderConfig`, `Tier`.
  - `HeuristicClassifier` — zero-cost rule-based classifier with destructive-tool awareness baked in.
  - `LLMClassifier` — asks a small/cheap LLM to label task difficulty per turn.
  - `SmartProvider` — `LLMProvider` implementation that wraps several configured tiers and dispatches each call to the classifier's chosen tier; supports `previewDecision`, `getLastDecision`, per-call `force_tier` overrides, and a fallback chain that emits `on_decision` / `on_fallback` events.
