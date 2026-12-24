# Product search modes

Settings → Product search method offers Adaptive search (default) and Exhaustive search. Selection is saved locally and attached to each submitted shopping line. Exhaustive lookup never reuses adaptive catalogue rows or interrupted checkpoints.

Global search is unchanged. For each individual store/query, Adaptive observes newly encountered distinct SKU identities (normalized title fallback), using conservative name/category/near-spelling relevance. After at least one potentially relevant result, it stops at a settled snapshot only when at least 20 consecutive irrelevant identities and at least two entirely irrelevant new-result batches have been observed. Duplicates and repeated DOM reads do not count; a plausible match resets the streak. No cutoff runs without the matcher or on an empty/no-match prefix.

The observed batch is retained, and normal fee discovery and other stores continue. An adaptive cutoff is deliberately incomplete coverage, not a timeout/retry and not proof of global optimality. Exhaustive disables this heuristic, not ordinary safety caps or network failure reporting. Thresholds are initial defaults; live retailer ordering and performance require device validation. The optimizer is unchanged.

Regression: `node android/tests/adaptive-search.cjs`. Also run full Android/Windows workflows.
