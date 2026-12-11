# Android search cancellation and Back-navigation validation

- PR #43 candidate fixes the queued foreground-service cancellation race observed in #42 run 48480057569. The immediate start/stop instrumentation regression and existing BackgroundSearchServiceTest passed on API 30 and API 36 at 62a199c0890d7abcf40491fd02696dd8e2b596bc; API 36 completed successfully, desktop and browser also passed.
- The API 30 BackDispatcherTest timed out in JavaScript callbacks around opening the synthetic empty modal on both main (48485377298) and #43 (48485520419). This is a separate unresolved failure; the exact cause is not confirmed.
- Replace the empty synthetic modal with a representative focusable close button, same choice-sheet class, and explicit focus assertion. Keep the original callback deadline, modal-close check, settings-tab check and return-to-list check after activity recreation. Improve timeout diagnostics. Do not treat this fixture hypothesis as a confirmed application fix; require fresh Android/desktop CI and investigate further if it fails.
- No physical-device or live-retailer validation performed.
