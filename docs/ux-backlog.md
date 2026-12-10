# Approved SabadChin UX backlog — 10 December 2026

Scope: 48 approved items. UX-014 expressly excluded. No changes to optimization objectives, fees, stock/quotas, address validation, retailer challenges, themes, fonts, five locales or privacy without approval. PR #39 is ignored by owner instruction. Merged and CI-validated does not mean physically tested.

| ID | Acceptance target | Status / evidence |
|---|---|---|
| UX-004 | Retain provisional results on cancellation without completed-cache promotion | Merged [#41](https://github.com/mojtaba-brz/ShopingCartOptimizer/pull/41); [Android](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48429019046), [Tests](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48429018933) passed |
| UX-005 | Resume explicitly completed work only, fresh/context-bound | PR #45: producer and side-effect-free candidate validator; resume and job-token transport pending |
| UX-010 | Actionable distinct errors and incomplete/empty guidance | Merged PR #44 first increment and #52 empty catalogue recovery; full taxonomy pending |
| UX-035 | Restore recoverable state after unexpected closure without credentials | Pending |
| UX-007 | Visible manual lock and reset | Merged PR #46; post-merge Android and Tests passed; physical-device verification pending |
| UX-008 | Clear results hierarchy | Merged PR #52: payable amount and coverage first, secondary observation details collapsed |
| UX-009 | Clear price uncertainty | Merged PR #52: estimated/known/unknown charges and incomplete coverage; independent UI review pending |
| UX-020 | Compare existing optimization modes | Merged PR #52 (includes #49); four existing modes compared without scoring change |
| UX-023 | Explain recommendations without unsupported claims | Merged PR #52 (includes #49); single and mixed item explanations |
| UX-024 | Show observation age/freshness | Merged PR #52: rendered observation age and expired reuse window warning; ongoing refresh review pending |
| UX-026 | Manage product exclusions centrally, reversible | Merged PR #52 (includes #49); reversible central exclusion management |
| UX-012 | Guided purchasing with retailer verification | PR #51: guidance/checklist integrated with #52, fresh CI pending; direct navigation pending |
| UX-013 | Improve shopping-list layout | Merged PR #52 optional list tools toolbar; full layout review pending |
| UX-016 | Bulk entry | Merged PR #52 (includes #47); multiline input |
| UX-017 | Optional quantity/unit fields | Merged PR #50: optional count; structured unit input pending |
| UX-018 | Frequent suggestions | Merged PR #52 (includes #48); saved-list frequency, not purchase history |
| UX-019 | Undo saved-list and individual-item deletion | Merged [#42](https://github.com/mojtaba-brz/ShopingCartOptimizer/pull/42); [Android](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48497433349), [Tests](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48497433355) passed; post-merge CI pending |
| UX-025 | Per-item search status | PR #51 integrated with current main; fresh CI pending |
| UX-045 | Import pasted text | Merged PR #52 (includes #47); plain-text paste |
| UX-015 | Multiple named validated addresses | Pending |
| UX-021 | Product sorting | Merged PR #52 (includes #49); display sorting |
| UX-022 | Product filters | Merged PR #52 (includes #49); display filters |
| UX-011 | Skippable introduction | Merged PR #50 after Android and Tests passed; first-use UI, device validation pending |
| UX-043 | Contextual guidance | Merged PR #50 after Android and Tests passed; contextual guide links |
| UX-027 | Group settings | Merged PR #50 after Android and Tests passed; four settings groups |
| UX-028 | Consistent ten themes | Merged PR #50 first increment; full ten-theme consistency audit pending |
| UX-029 | Adequate touch targets | Merged PR #50 first increment; device touch-target audit pending |
| UX-030 | TalkBack support | Merged PR #50 first increment; TalkBack testing pending |
| UX-031 | Small screens and large fonts | Merged PR #50 first increment; large-font/device audit pending |
| UX-032 | Consistent terminology | Pending |
| UX-033 | Responsiveness | Merged PR #52 avoids unnecessary list DOM reorder; profiling and wider performance work pending |
| UX-039 | Optional categorisation | Merged PR #52 (includes #48); optional display-only grouping |
| UX-040 | Savings with valid reference basket | Pending |
| UX-041 | Mark purchased | PR #51 session-local checklist integrated with current main; fresh CI pending |
| UX-042 | Share text | Merged PR #52 local list/basket sharing, multiline output and conditional uncertainty warning |
| UX-047 | Investigate retailer-cart transfer feasibility and rules | Research only; implementation requires explicit approval |
| UX-044 | Feedback | Merged PR #50 after Android and Tests passed; local feedback draft only |
| UX-034 | Evaluate default theme with evidence | Pending; no change without evidence |
| UX-036 | History | PR #54: explicit history; native persisted record passed, Android dialog regression pending |
| UX-037 | Favourites | Merged PR #52 (includes #48); local favourites |
| UX-038 | Explicit editable preferences | Pending |
| UX-046 | Optional recurring suggestions | PR #54: suggestions from explicit history; validation pending |
| UX-048 | Voice input | Pending; new permissions require approval |
| UX-049 | Image list recognition | Pending; new permissions/external processing require approval |
| UX-050 | Actual versus estimated spending/savings history | PR #54 partial: manually entered spending summary; verified savings pending |
| UX-051 | Budget | PR #51 budget display integrated with current main; fresh CI pending |
| UX-052 | Optional budget alternatives without changing modes | Pending |
| UX-053 | Collaborative lists | Pending; privacy/account architecture requires approval |

Related merged bug fix: [#43](https://github.com/mojtaba-brz/ShopingCartOptimizer/pull/43) foreground cancellation and back navigation; not an additional UX task. Physical-device, live-retailer and independent locale review remain outstanding. Reconcile this record against actual main, PR heads and CI each run. Do not equate prerequisite changes with completion of whole UX items.

Verified integrated #52 head 739ee826 passed all 11 jobs ([Android](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48607072995), [Tests](https://github.com/mojtaba-brz/ShopingCartOptimizer/actions/runs/48607072774)), merged d97671d. #53 Android corrections passed all 11 jobs and merged 949b885; no independent device/live retailer confirmation. #45 integrated checkpoint validation pending (Windows adaptive worker fixture correction dd2aaac); #54 UI regression pending. Reconcile all exact heads before merging.
