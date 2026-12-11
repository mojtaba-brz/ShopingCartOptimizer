# Approved SabadChin UX backlog — 10 December 2026

Scope: 48 approved items. UX-014 expressly excluded. No changes to optimization objectives, fees, stock/quotas, address validation, retailer challenges, themes, fonts, five locales or privacy without approval. PR #39 is ignored by owner instruction. Merged and CI-validated does not mean physically tested.

| ID | Acceptance target | Status / evidence |
|---|---|---|
| UX-004 | Retain provisional results on cancellation without completed-cache promotion | Merged [#41](https://github.com/mojtaba-brz/ShopingCartOptimizer/pull/41); [Android](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48429019046), [Tests](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48429018933) passed |
| UX-005 | Resume explicitly completed work only, fresh/context-bound | PR #45: producer and side-effect-free candidate validator; resume and job-token transport pending |
| UX-010 | Actionable distinct errors and incomplete/empty guidance | Merged PR #44 first increment; PR #52 adds empty catalogue recovery; full taxonomy pending |
| UX-035 | Restore recoverable state after unexpected closure without credentials | Pending |
| UX-007 | Visible manual lock and reset | Merged PR #46; post-merge Android and Tests passed; physical-device verification pending |
| UX-008 | Clear results hierarchy | PR #52: payable amount and coverage first, secondary observation details collapsed; fresh integration CI pending |
| UX-009 | Clear price uncertainty | PR #52: separate estimated amounts, known charges, unknown charges and incomplete coverage; integration review pending |
| UX-020 | Compare existing optimization modes | PR #49 original CI passed; integrated in PR #52 pending combined CI |
| UX-023 | Explain recommendations without unsupported claims | PR #49 original CI passed; integrated in PR #52 pending combined CI |
| UX-024 | Show observation age/freshness | PR #52 adds observation time, rendered age and expired reuse window warning; integration pending |
| UX-026 | Manage product exclusions centrally, reversible | PR #49 original CI passed; central reversible exclusion management in PR #52 pending combined CI |
| UX-012 | Guided purchasing with retailer verification | PR #51 guidance/checklist first increment; direct navigation pending |
| UX-013 | Improve shopping-list layout | PR #52 includes optional list tools toolbar; full layout review pending |
| UX-016 | Bulk entry | PR #47 original CI passed; integrated in PR #52 pending combined CI |
| UX-017 | Optional quantity/unit fields | Merged PR #50: optional count; structured unit input pending |
| UX-018 | Frequent suggestions | PR #48 original CI passed; integrated in PR #52; saved-list frequency, not purchase history |
| UX-019 | Undo saved-list and individual-item deletion | Merged [#42](https://github.com/mojtaba-brz/ShopingCartOptimizer/pull/42); [Android](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48497433349), [Tests](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48497433355) passed; post-merge CI pending |
| UX-025 | Per-item search status | PR #51 first implementation; Android CI pending |
| UX-045 | Import pasted text | PR #47 original CI passed; integrated in PR #52 pending combined CI |
| UX-015 | Multiple named validated addresses | Pending |
| UX-021 | Product sorting | PR #49 original CI passed; integrated in PR #52 pending combined CI |
| UX-022 | Product filters | PR #49 original CI passed; integrated in PR #52 pending combined CI |
| UX-011 | Skippable introduction | Merged PR #50 after Android and Tests passed; first-use UI, device validation pending |
| UX-043 | Contextual guidance | Merged PR #50 after Android and Tests passed; contextual guide links |
| UX-027 | Group settings | Merged PR #50 after Android and Tests passed; four settings groups |
| UX-028 | Consistent ten themes | Merged PR #50 first increment; full ten-theme consistency audit pending |
| UX-029 | Adequate touch targets | Merged PR #50 first increment; device touch-target audit pending |
| UX-030 | TalkBack support | Merged PR #50 first increment; TalkBack testing pending |
| UX-031 | Small screens and large fonts | Merged PR #50 first increment; large-font/device audit pending |
| UX-032 | Consistent terminology | Pending |
| UX-033 | Responsiveness | PR #52 avoids unnecessary list DOM reorder when grouping disabled; profiling and wider performance work pending |
| UX-039 | Optional categorisation | PR #48 original CI passed; optional display-only grouping in PR #52 |
| UX-040 | Savings with valid reference basket | Pending |
| UX-041 | Mark purchased | PR #51 session-local checklist; Android CI pending |
| UX-042 | Share text | PR #52 integrates local list/basket sharing and fixes multiline output/conditional unknown-fee warning |
| UX-047 | Investigate retailer-cart transfer feasibility and rules | Research only; implementation requires explicit approval |
| UX-044 | Feedback | Merged PR #50 after Android and Tests passed; local feedback draft only |
| UX-034 | Evaluate default theme with evidence | Pending; no change without evidence |
| UX-036 | History | Pending |
| UX-037 | Favourites | PR #48 original CI passed; local favourites in PR #52 |
| UX-038 | Explicit editable preferences | Pending |
| UX-046 | Optional recurring suggestions | Pending |
| UX-048 | Voice input | Pending; new permissions require approval |
| UX-049 | Image list recognition | Pending; new permissions/external processing require approval |
| UX-050 | Actual versus estimated spending/savings history | Pending |
| UX-051 | Budget | PR #51 budget display; Android CI pending |
| UX-052 | Optional budget alternatives without changing modes | Pending |
| UX-053 | Collaborative lists | Pending; privacy/account architecture requires approval |

Related merged bug fix: [#43](https://github.com/mojtaba-brz/ShopingCartOptimizer/pull/43) foreground cancellation and back navigation; not an additional UX task. Physical-device, live-retailer and independent locale review remain outstanding. Reconcile this record against actual main, PR heads and CI each run. Do not equate prerequisite changes with completion of whole UX items.
