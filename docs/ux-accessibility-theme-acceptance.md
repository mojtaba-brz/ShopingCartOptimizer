# UX-030 / UX-034 — Accessibility and default theme evaluation

Baseline 351fb8f. Retain the current Ancient Iran default and all user-selected themes.

## Automated evidence

The existing browser theme matrix asserts 4.5:1 contrast for defined palette pairs, font loading, layout, icon geometry and no horizontal overflow. Export its 20 theme/scheme cases to theme-evaluation.json alongside matching screenshots in the browser-ui-previews CI artifact. This is measured browser palette and layout evidence, not a complete WCAG audit, user preference score or physical-device result. No theme is automatically ranked or selected.

The exchange dialog identifies its review status and preview, disables import until a successful review, invalidates the review on editing, and returns focus to its opener on close. Regression exercises invalid input, successful review, invalidation and focus restoration. Existing Android modal/back tests remain unchanged.

## Physical TalkBack acceptance protocol (not yet executed)

Run on API 30 and a current physical Android device with TalkBack enabled, both Persian RTL and English LTR. Verify announcement of navigation/current page, product names and quantity steps, item search status, progress without excessive announcements, choice sheets, budget and purchase controls, history/reference selection, and list exchange review/import. Confirm focus after closing dialogs, deleting items, returning from settings and activity recreation. Record device, OS/WebView/TalkBack versions, theme, locale, step, expected/observed behavior and pass/fail. Repeat with enlarged system fonts and dark mode. Automated checks cannot replace this.

## Default-theme preference protocol (not yet executed)

Compare the same fixture list, results and settings screenshots for all ten themes, in light and dark modes. Use the same content and geometry; randomize order independently of the current default. Collect voluntary rankings for readability, ease of finding controls and appearance, with locale and color scheme noted; do not collect addresses, shopping data or identity. Record sample size and selection method, report disagreement and accessibility failures separately. Do not select a default solely by contrast or a fabricated survey. Change the default only after reviewing actual preference evidence, and preserve explicit saved preferences.

Fresh CI and human acceptance are pending.

## UX-034 exclusive follow-up — offline preference survey

The owner has deferred all other incomplete UX items. Use the `theme-preference-study` artifact from this PR's Android workflow: extract the ZIP, open `theme-preference.html` locally, select light or dark, rate all ten randomly ordered options and export the JSON. Each option shows the same fictional shopping list, suggested basket and settings rendered by the actual app at 412×915. Theme labels may be visible inside screenshots; this is order-randomised, not a fully blinded study. No telemetry, service, live prices, identity or real shopping data. The automated test exports synthetic responses only to verify mechanics, not as preference evidence, and does not upload those responses. Collect real voluntary response files and review the distribution of ratings and preferred defaults separately for light/dark. Current default remains Ancient Iran until actual preference evidence is available. All other incomplete UX items, including PR #66, are deferred.
