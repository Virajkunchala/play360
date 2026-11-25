# Channel pricing delivery plan

Authority: CHANNEL_PRICING_HARNESS.md and the user's 14 October 2026 independent-channel decision.

| Phase | Delivered slice | Verification / remaining work |
|---|---|---|
| 1: Storage | Migration 019 adds channel to existing sport rate primary key; pre-existing versions remain walk_in; no live partner backfill | Fresh migrations tested; user database update awaits running PostgreSQL. Keep old migrations untouched. |
| 2: Administration | Existing staff endpoints accept validated channel selection; per-channel expected versions, atomic weekday/weekend activation, channel-labelled audit, scope/role checks | API tests cover isolation, unauthorized access, version races, missing/zero and category ambiguity. Existing manager authorization preserved. |
| 3: Console | Owner/manager channel selector, category prices, native basis, configuration version/status and Playo unsynchronized notice | Browser tests cover saving and revisiting independent partner amounts; stale loads ignored. |
| 4: Consumption | Walk-in reads only its channel; KheloMore reads current channel tariffs using business date rather than old cell amounts | Tests cover previously generated cells, weekday/weekend, payment mismatch and unchanged replay receipts. Playo wire payloads unchanged. |
| 5: Release | Build, real-PostgreSQL backend and browser verification; runbook/setup and compatibility warnings | Apply 019 locally with database running, restart API and explicitly configure KheloMore sellable categories. Partner certification/VPS testing remain separate. |

No invented Playo price synchronization, partner-key frontend access, historical financial rewrites or changes to production gating. Membership prices remain in the existing membership plan/agreement model.
