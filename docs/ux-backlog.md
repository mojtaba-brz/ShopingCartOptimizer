# Approved SabadChin UX backlog — implementation checkpoint 11 December 2026

Scope: 48 approved items. UX-014 expressly excluded. No changes to optimization objectives, fees, stock/quotas, address validation, retailer challenges, themes, fonts, five locales or privacy without approval. PR #39 is ignored by owner instruction. Merged and CI-validated does not mean physically tested.

| ID | Acceptance target | Status / evidence |
|---|---|---|
| UX-004 | Retain provisional results on cancellation without completed-cache promotion | Merged #41; automated cancellation coverage. |
| UX-005 | Resume explicitly completed work only, fresh/context-bound | Merged #45, #55–57; exact-row resume in memory. Repeated interruption and restart may require new searches. |
| UX-010 | Actionable distinct errors and incomplete/empty guidance | Merged #44, #52, #58; diagnostic taxonomy and recovery controls. |
| UX-035 | Restore recoverable state after unexpected closure without credentials | Merged #59; bounded structured draft recovery and interruption marker; no automatic search restart. |
| UX-007 | Visible manual lock and reset | Merged #46; manual lock/reset. |
| UX-008 | Clear results hierarchy | Merged #52; results hierarchy. |
| UX-009 | Clear price uncertainty | Merged #52; uncertainty and coverage labels. |
| UX-020 | Compare existing optimization modes | Merged #52; existing mode comparison. |
| UX-023 | Explain recommendations without unsupported claims | Merged #52; recommendation explanations. |
| UX-024 | Show observation age/freshness | Merged #52; observation age and expiry warning. |
| UX-026 | Manage product exclusions centrally, reversible | Merged #52; reversible exclusions. |
| UX-012 | Guided purchasing with retailer verification | Merged #51; guided purchase checklist, observed links/copy fallback. Follow-up fixes the actual Jet .com host; live navigation pending. |
| UX-013 | Improve shopping-list layout | Merged #52, #58; shopping row layout and controls. |
| UX-016 | Bulk entry | Merged #52; bulk entry. |
| UX-017 | Optional quantity/unit fields | Merged #50, #58; count and structured size/unit entry. |
| UX-018 | Frequent suggestions | Merged #52; saved-list frequency suggestions. |
| UX-019 | Undo saved-list and individual-item deletion | Merged #42; undo deletion. |
| UX-025 | Per-item search status | Merged #51; accessible per-item search status. |
| UX-045 | Import pasted text | Merged #52; pasted text import. |
| UX-015 | Multiple named validated addresses | Merged #59; named local addresses, existing coverage revalidation; live confirmation pending. |
| UX-021 | Product sorting | Merged #52; sorting. |
| UX-022 | Product filters | Merged #52; filters. |
| UX-011 | Skippable introduction | Merged #50; skippable introduction. |
| UX-043 | Contextual guidance | Merged #50; contextual guidance. |
| UX-027 | Group settings | Merged #50; grouped settings. |
| UX-028 | Consistent ten themes | Merged #58; ten-theme browser geometry checks; visual/device acceptance pending. |
| UX-029 | Adequate touch targets | Merged #58; 44px shopping targets and browser checks; device audit pending. |
| UX-030 | TalkBack support | Partial: merged #58; accessible labels/focus; follow-up improves exchange dialog focus and review gating. Physical TalkBack acceptance outstanding. |
| UX-031 | Small screens and large fonts | Merged #58; 320px and enlarged-text checks; device acceptance pending. |
| UX-032 | Consistent terminology | Partial: merged #59; canonical phrase lookup; follow-up resolves nine untranslated diagnostics and three inconsistent aliases in browser and native lookup. Independent language review still outstanding. |
| UX-033 | Responsiveness | Merged #58; 15-item render samples 1.6–2.4ms in CI browser, not device latency. |
| UX-039 | Optional categorisation | Merged #52; optional grouping. |
| UX-040 | Savings with valid reference basket | Merged #59; equal-quantity reference estimates with known costs; follow-up records an explicit named baseline. Actual savings not verified. |
| UX-041 | Mark purchased | Merged #51; session-local purchased checklist. |
| UX-042 | Share text | Merged #52; text sharing without delivery location. |
| UX-047 | Investigate retailer-cart transfer feasibility and rules | Research only: no authorised consumer cart-write mechanism established. No account/cart mutation reintroduced. |
| UX-044 | Feedback | Merged #50; local feedback draft. |
| UX-034 | Evaluate default theme with evidence | Evaluation follow-up exports comparable 20-case automated theme metrics and previews; retain existing default until real user preference evidence is collected. |
| UX-036 | History | Merged #54; local history and explicit backup/restore. |
| UX-037 | Favourites | Merged #52; local favourites. |
| UX-038 | Explicit editable preferences | Merged #59; explicit preferences preserve default inference until changed. |
| UX-046 | Optional recurring suggestions | Merged #54; recurring suggestions with opt-out. |
| UX-048 | Voice input | Partial: merged #59; keyboard dictation handoff, dedicated native speech recognition not implemented. |
| UX-049 | Image list recognition | Partial: merged #59; optional browser TextDetector; Android/Persian OCR outstanding. |
| UX-050 | Actual versus estimated spending/savings history | Merged #54; monthly entered spending and estimate comparison; follow-up records and aggregates explicitly selected comparable reference estimates. Actual savings not verified. |
| UX-051 | Budget | Merged #51, #59; pre/post-search budget and display-only updates. |
| UX-052 | Optional budget alternatives without changing modes | Merged #59; cheaper comparable existing-mode options. |
| UX-053 | Collaborative lists | Partial: merged #59; explicit validated list exchange; merged #65 user-triggered native/browser sharing; receiving follow-up adds validated Android text sharing with explicit review. No live collaborative synchronization. |

Related merged bug fix: [#43](https://github.com/mojtaba-brz/ShopingCartOptimizer/pull/43) foreground cancellation and back navigation; not an additional UX task. Physical-device, live-retailer and independent locale review remain outstanding. Reconcile this record against actual main, PR heads and CI each run. Do not equate prerequisite changes with completion of whole UX items.

## Current integration checkpoint

PRs #51, #54, #58 and #59 are merged. Main 8f30410 is the post-#59 baseline. The final #59 head aa6b19e passed all eleven jobs: [desktop tests](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48728156592), [Android and browser](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48728156577). Every approved item has implementation or research coverage, but partial and research entries must not be counted as fully accepted. Device, live-retailer, user-preference and independent locale testing remain outstanding. This follow-up corrects the observed retailer-link allowlist and adds focused regression tests; its own CI is pending.
