# UX-005 — first checkpoint protocol increment

Both desktop and Android collectors now publish explicit per-row checkpoint metadata in provisional snapshots: `checkpoint_complete` is true only when every queued operation for that query has finished, its merged catalogue is nonempty, and no warning/error is recorded. Compute the flag before including active-worker products. `checkpoint_started_at_ms` is the conservative start of the entire collector run, not the timestamp of a refreshed snapshot. Existing duplicate-query expansion, department filtering, address verification, search caps, fee observations and retailer challenge handling are unchanged. This means finished bounded work, **not** verified full inventory coverage.

No consumer trusts these markers yet: the completed cache, cancellation, resume actions and persistence are unchanged. Next increment must validate checkpoint metadata, exact job identity (including query/name/department), delivery context and 15-minute freshness; separate incomplete rows from reusable completed work; preserve relevant observed fees and existing manual selection/reset semantics; add regression tests for stale/mismatched/warned rows and cancellation. The explicit full-list refresh must still refresh every requested item. Conservative false negatives (missing checkpoint due to preview throttling) are acceptable; unsafe reuse is not.

Regression additions: Android checkpoint predicate and preview assertions; desktop fixture checks stable timestamps and no incomplete snapshot marked complete. Fresh CI and physical-device/live-retailer validation pending. This is only an enabling step, not completion of UX-005.

## Consumer validation increment

`Session.checkpointCandidates` now validates the full submitted row set, exact current row identity, delivery context, explicit completion, bounded nonempty products, no warnings/errors, and conservative 15-minute observation lifetime. It is intentionally side-effect free and does not yet change the resume UI or completed cache. Added regression cases to the existing session test. Job-level unique token transport, consumption and explicit resume remain pending; do not treat this as complete UX-005 or UX-035. CI required.

## Integrated Windows adaptive-worker regression

Head 6e7d1f44: Windows Python 3.10 job 149369103590 failed tests.desktop_browser_check at maximum active_workers == 4; five other desktop jobs and Android API30/browser/build passed. The resource mock reduced workers on its second call, which is the monitor's first two-second tick even if cold-page startup (bounded to two at a time) has not finished. Make the simulated pressure contingent on observed four active workers, keep global fixture responses pending until that pressure is applied (bounded wait), then retain all existing assertions for four active workers, one final worker, unchanged cart count, all four results, 24 products each, no errors and complete queue drainage. No production worker settings or collector deadlines changed. Fresh CI required; no assertion that the failure is definitively explained until validated.


## Job identity transport increment

Desktop stamps the existing service job UUID on partial and final results at the service boundary, overriding any collector-supplied value. Android generates an activity-local search UUID and includes it in inline status, preview and persisted final result. The shared retailer layer announces authoritative job IDs via `cartwise:auto-job` independently of preview contents. Candidate validation now requires the caller's expected job ID and rejects missing or mismatched IDs, even when submitted rows and delivery context are identical. Desktop service and shared-session regression cases exercise the ID checks. No checkpoint promotion, UI resume, new persistence, optimizer changes or altered search limits in this increment; active-job lifecycle integration and actual resumption are still required. CI and device validation pending.


## Active job lifecycle increment

The shared UI now binds the first independent bridge job announcement while busy, preserves the submitted row set for checkpoint validation, rejects mismatched tagged payloads and retires the last job ID when the operation finishes. A cancelled reviewable job can stage only independently identified, validated completed rows in session memory, without touching the completed catalogue cache. Revalidation checks freshness, delivery and current row identity; reset clears staged candidates. Untagged legacy previews/results remain supported when no active token is known, and untagged terminal errors remain supported for pre-launch/native bridge failures. Android durable final-result recovery after a WebView reload remains supported; a restored job without independently retained submitted rows cannot stage checkpoints. No resume action or promotion in this increment. Regression cases cover cancellation staging, stale tagged events, context, expiry and reset. CI pending.


## Explicit resume planning increment

`Session.resumePlan` creates a read-only-in-effect plan from validated staged checkpoints. Every current row without an individually matching checkpoint is scheduled again, even if its query aliases a completed row or an ordinary cached result. It copies reused row data and preserves the original observation timestamp. `Session.resumedRow` rechecks delivery context, exact row identity, invalidation and expiry before consumption; quantity-only changes remain compatible. No fallback to the ordinary query-keyed cache is provided for an expired skipped row. This is intentionally a planning/validation API, not an enabled resume UI or completed-cache promotion. It is stacked on the active-job lifecycle increment so the latter can finish its CI independently. Regression cases cover duplicate rows, quantity edits, name/query/department changes, invalid IDs, context, clock rollback and expiry. Full UI integration and fees handling remain pending.


### Lifecycle CI follow-up

Head 277ee35: six desktop matrix jobs, Android build, API 36 and publication kit passed; browser-ui and API 30 failed. Four desktop browser fixtures (desktop-ui, workflow012, ui016, workflow017) announced IDs but omitted `search_job_id` on results/previews, and reused constant job IDs across successive requests. This contradicts the service contract now verified by desktop tests. Give every simulated job a distinct ID and echo it on all corresponding payloads. Keep every existing assertion, including stale-event rejection. API 30 BackDispatcherTest timed out on a JavaScript callback after recreation; cause not established, do not relax its test or assume a transient failure. Fresh full CI required.


## Explicit resume UI increment

The cancelled-results summary offers a translated Resume search action only when independently validated checkpoints remain. It revalidates at click time, preserves manual choices, and sends every unmatched row (including duplicate-query rows) to the collector. The resumed view composes validated checkpoints and new rows by exact submitted identity and original observation time, outside the query cache. Invalidated or expired skipped rows become unmatched; regular search after a resumed view conservatively refreshes the current list. Explicit full refresh still clears manual choices. Resumed results are session-local; no interrupted snapshot fee or cart quote is promoted. The view uses existing stored observations and fresh results from the new search; missing fee information stays unknown. Repeated cancellation may lose previously skipped rows rather than reuse unvalidated work. Full Android/browser CI, live retailer and physical-device testing are pending. New regressions exercise exact composition, expiry, no cache promotion, actual resumed submission and full refresh after resumption.

Desktop now echoes the validated submitted row identities in final as well as provisional payloads at the service boundary. The resume UI rejects any final response that does not match the exact resume submission before accepting new fee observations. This closes a desktop/Android contract mismatch discovered during integration review.
