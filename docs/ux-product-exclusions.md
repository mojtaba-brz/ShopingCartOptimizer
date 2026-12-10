# Product exclusions — PR #37

Reconciled with the UX-004 live/cancelled search implementation. Reversible offer-level exclusions are scoped to a shopping line identity and delivery context, held only in memory, and applied to every automatic basket mode before solving. Excluding a manually selected offer explicitly releases its lock; restoring the offer makes it eligible again without locking it. Existing store filtering, manual selection policy, cached catalogue data, price and fee objectives remain unchanged. Review of excluded offers stays available in the picker. Central cross-list management (UX-026) remains separate.

Regression coverage: browser fixture checks manual exclusion, solver input, disabled selection, restoration and no silent manual lock. Existing live and cancellation assertions remain intact. Fresh CI on the integrated head is required before merge; physical-device and independent locale review remain outstanding.
