# Approved SabadChin UX backlog — 10 December 2026

Scope: 48 approved items. UX-014 expressly excluded. No changes to optimization objectives, fees, stock/quotas, address validation, retailer challenges, themes, fonts, five locales or privacy without approval. PR #39 is ignored by owner instruction. Merged and CI-validated does not mean physically tested.

| ID | Acceptance target | Status / evidence |
|---|---|---|
| UX-004 | Retain provisional results on cancellation without completed-cache promotion | Merged [#41](https://github.com/mojtaba-brz/ShopingCartOptimizer/pull/41); [Android](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48429019046), [Tests](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48429018933) passed |
| UX-005 | Resume explicitly completed work only, fresh/context-bound | Pending; checkpoint protocol not implemented |
| UX-010 | Actionable distinct errors and incomplete/empty guidance | First increment [#44](https://github.com/mojtaba-brz/ShopingCartOptimizer/pull/44) merged after 11 passing jobs; remaining empty/incomplete guidance and taxonomy pending |
| UX-035 | Restore recoverable state after unexpected closure without credentials | Pending |
| UX-007 | Visible manual lock and reset | Implementation in feature/ux-manual-lock; explicit per-item return to automatic selection; CI pending |
| UX-008 | Clear results hierarchy | Pending |
| UX-009 | Clear price uncertainty | Pending |
| UX-020 | Compare existing optimization modes | Pending |
| UX-023 | Explain recommendations without unsupported claims | Pending |
| UX-024 | Show observation age/freshness | Pending |
| UX-026 | Manage product exclusions centrally, reversible | Per-offer prerequisite [#37](https://github.com/mojtaba-brz/ShopingCartOptimizer/pull/37) merged, central management pending |
| UX-012 | Guided purchasing with retailer verification | Pending |
| UX-013 | Improve shopping-list layout | Pending |
| UX-016 | Bulk entry | Pending |
| UX-017 | Optional quantity/unit fields | Pending |
| UX-018 | Frequent suggestions | Pending |
| UX-019 | Undo saved-list and individual-item deletion | Merged [#42](https://github.com/mojtaba-brz/ShopingCartOptimizer/pull/42); [Android](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48497433349), [Tests](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48497433355) passed; post-merge CI pending |
| UX-025 | Per-item search status | Pending |
| UX-045 | Import pasted text | Pending |
| UX-015 | Multiple named validated addresses | Pending |
| UX-021 | Product sorting | Pending |
| UX-022 | Product filters | Pending |
| UX-011 | Skippable introduction | Pending |
| UX-043 | Contextual guidance | Pending |
| UX-027 | Group settings | Pending |
| UX-028 | Consistent ten themes | Pending |
| UX-029 | Adequate touch targets | Pending |
| UX-030 | TalkBack support | Pending |
| UX-031 | Small screens and large fonts | Pending |
| UX-032 | Consistent terminology | Pending |
| UX-033 | Responsiveness | Pending |
| UX-039 | Optional categorisation | Pending |
| UX-040 | Savings with valid reference basket | Pending |
| UX-041 | Mark purchased | Pending |
| UX-042 | Share text | Pending |
| UX-047 | Investigate retailer-cart transfer feasibility and rules | Research only; implementation requires explicit approval |
| UX-044 | Feedback | Pending |
| UX-034 | Evaluate default theme with evidence | Pending; no change without evidence |
| UX-036 | History | Pending |
| UX-037 | Favourites | Pending |
| UX-038 | Explicit editable preferences | Pending |
| UX-046 | Optional recurring suggestions | Pending |
| UX-048 | Voice input | Pending; new permissions require approval |
| UX-049 | Image list recognition | Pending; new permissions/external processing require approval |
| UX-050 | Actual versus estimated spending/savings history | Pending |
| UX-051 | Budget | Pending |
| UX-052 | Optional budget alternatives without changing modes | Pending |
| UX-053 | Collaborative lists | Pending; privacy/account architecture requires approval |

Related merged bug fix: [#43](https://github.com/mojtaba-brz/ShopingCartOptimizer/pull/43) foreground cancellation and back navigation; not an additional UX task. Physical-device, live-retailer and independent locale review remain outstanding. Reconcile this record against actual main, PR heads and CI each run. Do not equate prerequisite changes with completion of whole UX items.
