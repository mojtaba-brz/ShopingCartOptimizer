# Optimization diagnostic replay

Export the JSON report from the results screen and run, from the repository root:

```sh
node scripts/replay-optimization.cjs sabadchin-optimization-case.json
```

The command writes JSON to standard output and reads only the captured inputs. For v2 clipboard parts saved as individual files, supply every part in order:

```sh
node scripts/replay-optimization.cjs part1.json part2.json part3.json
```

The replay rejects missing, repeated, out-of-order or accidentally corrupted parts. The checksum is for accidental transport errors, not authentication. Legacy v1 parts cannot be checked and are rejected. The downloaded JSON itself has no checksum. A reconstructed report describes available inputs at export time, not necessarily the inputs of the earlier run. Reports may contain shopping-list and catalogue information; inspect them before sharing. New reports include the approximate proof start time. Replay advances a virtual clock from that time so quote freshness and promotion expiry are evaluated in the original time frame. Old or reconstructed reports do not reliably contain that start time; replay uses the current clock and reports `clock_reconstructed: false`. Replay uses the current code and machine, so execution time, resource limits and a promotion expiring during execution may still differ from the original run.
