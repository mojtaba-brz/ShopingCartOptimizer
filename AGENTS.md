# CartOptimizer maintenance

- Keep desktop web and Android changes together. Shared shopping, matching,
  quantity/unit-price comparison, result presentation and themes belong in the
  common web assets. Implement retailer access through `CartwiseRetailer`.
- Never silently fall back to the reviewed-offer workflow when automatic access
  is unavailable. Report the actual dependency or connection problem.
- Use `cartoptimizer/release.json` as the release/version authority. Update build
  artifact labels and release documentation in the same change. Run the release
  synchronization test and both desktop/Android flow checks.
- Preserve selected delivery locations; validate a new point with Jet before
  storing it. Do not export login state, credentials or personal browser profiles.
- Distinguish platform-specific capabilities and actual live verification from
  fixture tests. Do not claim complete inventory coverage when capped or partial.
- Do not persist signing keys in the repository, artifacts or workflow caches.

- Use the shared `jet-search-task.js` for independent desktop/Android search pages.
  Bound concurrency using available hardware. Keep cart-count limits independent
  of browser concurrency: base three carts, adaptive expansion within the measured
  budget. Do not restore a top-20 candidate cutoff.
- Group basket lines by verified merchant identity. Charge each store separately;
  unknown fees must stay unknown. Keep unit-price option ranking separate from
  whole-basket payable-cost estimates.

- Keep merchant business type in identities and fee observations. Optimize each department independently, including single/two/three-store and selected-store modes. Never infer a bigger physical request from a cheaper package size.
- Reuse only address/mode-bound fresh catalogue data; always prune deleted items and recompute quantities. Map points require the same range verification as text addresses.

- Use package-size.js for multipack contents and two-ply-equivalent tissue sheets. Never multiply explicit total weights again; keep ambiguous labels unknown.
- Ordinary discounts repeat for every unit. Amazing quotas are shared across all goods in each typed merchant basket (supermarket two packages, other types one); allocate them with fees and thresholds, not independently per product. Never call a struck ordinary price the verified post-amazing price without evidence.
- Automatic search commits valid shopping drafts and ignores unrelated hidden legacy drafts. Reverted inputs must clear stale dirty flags; invalid shopping input must remain editable without refresh.

## Branch policy — owner preference

- `main` is the only long-lived branch and the canonical source/download branch.
- The owner authorizes merging completed, validated updates into `main` and removing their fully merged work branches. Do not deliver a finished update only on a feature branch or leave a completed PR unmerged merely to ask for permission again.
- Use a temporary branch/PR when useful during work, then merge it before reporting completion. Prefer merge commits so branch containment and history remain verifiable. Never force-push or rewrite `main`.
- Respect repository protections and fix actual app regressions before merging. Report incomplete checks honestly; never relabel infrastructure failures as passing tests.
- Automatic cleanup may delete only inactive, unprotected heads whose commits are contained in `main`, using an expected-SHA deletion lease. Preserve open-PR branches and any unmerged work.

- Never over-engineer (no over-programming). Use the simplest implementation that fully meets the current requirements; remove unused code and repeated work, and avoid speculative features, unnecessary abstractions, dependencies, or architecture. Keep essential correctness checks.

- Automatic count requests are consumer pieces, including boxes/cans inside multipacks; never auto-buy excess pieces for a cheaper unit price. Explicit weight/volume demand may round to whole packages. Keep manual excess choices visible.
- Basket modes (best/single/two/three/selected-store) compare effective unit prices only within the same requested line, after allocated promotions. Discard a basket when another has no worse unit price for every line and a strictly better price for at least one. Choose the lowest payable estimate among the remaining baskets, including observed charges; never sum or normalize unrelated unit prices. Prefer fully priced fee estimates and disclose unknown charges. Exclude product allocations requiring unknown prices, including unverified post-Amazing fallback prices. Keep the independent unit-price mode and individual product review. Preserve manual choices when switching modes unless the user chooses to reset them.

- Amazing entitlements require distinct product identities (catalogue ID, normalized-title fallback). Count a SKU as amazing at most once per order. The same SKU may receive the Amazing price in a separate order within observed promotion stock. Supermarket orders allow two different amazing SKUs, other types one. Respect promotion expiry and any observed account limits.
- Separate unique-store limits from order counts. Repeated orders use whole existing packages without inflating the request. Check every order’s minimum, free-delivery threshold and observed fees. Recommend a split only with known fees/prices and a lower known payable total than that merchant’s unsplit basket. Never reuse a single observed checkout total to verify multiple orders.
- For fixed goods at a merchant, allocate amazing slots and order splits by the lowest payable cost after observed fees and thresholds. Do not weight promotion savings by normalized unit-price ratios; compare basket totals after observed fees.

- A requested line may mix matching SKUs/brands. Keep the original line as one effective unit-price contribution; conserve requested consumer pieces across multipacks. Never overwrite parts sharing an item ID in display or checkout matching. Manual whole-line product/quantity selections remain locked until reset.

- For automatic selection of an explicit volume request, exclude any individual package larger than the requested per-unit volume. Smaller packages, including multipacks, may round up to cover demand; deliberate manual product selections remain available. When equal-size products differ in product price and delivery charges, compare their final payable totals; a lower product unit price alone must not override a lower final payable total.
