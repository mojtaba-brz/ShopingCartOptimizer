# Security and privacy

Sabadchin is an independent shopping-basket optimizer. Report suspected security or privacy issues privately to the support address published in [PRIVACY.md](PRIVACY.md); do not attach passwords, retailer tokens, customer addresses or banking data.

## Release invariants

- No physical device location, camera, microphone, contacts, SMS, accessibility, broad storage or installation permissions. The delivery point is manually selected; retailer requests for device geolocation are denied.
- Keep retailer content separate from the local planner's native JavaScript bridge. Do not bypass TLS errors. Maintain HTTPS, disabled file/content access and mixed-content blocking.
- Test builds are for CI/testing only. Never publish them as production APKs. Public APKs must pass the final merged-manifest check, signature verification against the owner-pinned SHA-256 certificate and artifact checksum checks.
- Review every new dependency, destination and data field; update both privacy policy versions and store declarations before changing data handling.
- CI gates are baseline checks, not a penetration test or Google approval. Review origin/redirect and bridge security, dependency vulnerabilities and live network behavior before release.

## Owner setup

1. If signing is already configured, do not generate or upload a replacement key. Recover the public SHA-256 fingerprint of the existing **app signing** certificate using `keytool -list -v -keystore <existing-private-keystore>` locally or `apksigner verify --print-certs <trusted-signed-apk>`. Verify it against the original key; never replace the key just to pass CI.
2. In GitHub Settings → Secrets and variables → Actions → Variables, set `SABADCHIN_SIGNING_CERT_SHA256` to that fingerprint (not a password or private key). Keep the existing CARTWISE signing secrets private. A missing/mismatched fingerprint blocks public release. Do not mark the publication checklist complete without evidence.
3. Before moving from a debug-signed APK to the publisher-signed release, export lists and confirm restoration. A change of signing certificate may require uninstalling the old build.
4. Register the package and verify your developer identity via https://developer.android.com/developer-verification. If Play Protect incorrectly warns or blocks the signed APK, use https://support.google.com/googleplay/android-developer/answer/2992033 and https://support.google.com/googleplay/android-developer/contact/protectappeals. Attach the exact warning, APK version/download URL and certificate/file hashes if requested. No guarantee of acceptance; do not ask users to disable protection.

## Verification

Run the Android CI suite and inspect the signed APK on a real device with Play Protect enabled. Test search, manual address selection, saved-address restoration, background search without notification permission, and account/checkout flows. Confirm privacy disclosures against live traffic. The owner must complete store and legal declarations separately.
