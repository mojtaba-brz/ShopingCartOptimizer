# UX search recovery — approved backlog

Scope: UX-004 (first change), UX-005, UX-010 and UX-035. UX-014 (repeat delivery address on all main pages) is explicitly excluded by owner. Keep Android and Windows behavior aligned; do not change existing optimization objectives, fee or stock rules, languages, or themes. Coordinate rather than duplicate PR #37 product exclusions and PR #39 privacy work.

## First increment: UX-004

- Retain the latest validated in-memory provisional catalogue after explicit cancellation; distinguish it from active and completed searches.
- Keep review and manual choice controls available while stopped. Never promote incomplete data into the completed cache, present it as verified, or claim coverage.
- Clear or invalidate on a new search, delivery-context change, deletion of all items or expiry. Keep the existing 15-minute catalogue validity limit; use the earliest applicable observation/cache timestamp as a conservative bound.
- Regression: cancellation after partial snapshots, review of retained alternatives, recalculation without cache promotion, and fresh final result after restarting.

## Remaining recovery increments

- UX-005: resume safely at independently verified completed work boundaries; incomplete catalogue rows must not count as complete. Preserve the address, shipment mode, current query/department and freshness guarantees.
- UX-010: actionable recovery messages for distinguishable connection, retailer, address, empty and incomplete results; preserve translations and no bypass of retailer challenges.
- UX-035: restore recoverable state after interruption or app closure with bounded retention, no credentials or profiles; test restart and stale-context handling.

Full validation requires Android and desktop CI, then real-device checks. Do not mark any task complete or merge a failing change.

## UX-010 first increment — actionable failed-search state

A terminal search failure shows its original diagnostic as text, with an explicit user-triggered retry or a targeted address/list recovery action for known diagnostics. Retry uses the last requested search mode, never silently retries or bypasses challenges. Unknown diagnostics are not assigned a speculative cause. Existing successful/cancelled search flows and cache rules are unchanged. Browser regression covers untrusted diagnostic rendering, no automatic retry, explicit retry, address recovery and no completed cache on failure. Full UX-010 still requires distinguishable incomplete/empty catalogue guidance and validation of native/desktop error categories; UX-005 still requires explicit completed-work checkpoints. New CI, physical-device and locale review pending.
