# Optimization diagnostic replay

Export the JSON report from the results screen and run, from the repository root:

```sh
node scripts/replay-optimization.cjs sabadchin-optimization-case.json
```

The command writes JSON to standard output and reads only the captured inputs. For v2 clipboard parts saved as individual files, supply every part in order:

```sh
node scripts/replay-optimization.cjs part1.json part2.json part3.json
```

The replay rejects missing, repeated, out-of-order or accidentally corrupted parts. The checksum is for accidental transport errors, not authentication. Legacy v1 parts cannot be checked and are rejected. The downloaded JSON itself has no checksum. A reconstructed report describes available inputs at export time, not necessarily the inputs of the earlier run. Reports may contain shopping-list and catalogue information; inspect them before sharing. Replay uses the current code, machine and time, so promotion expiry, resource limits and execution order may differ from the original run.
