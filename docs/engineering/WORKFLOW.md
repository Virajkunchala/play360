# Implementation workflow

1. Locate the requested task in the architecture backlog; identify owning modules and read their instructions.
2. Separate confirmed behavior from unspecified protocol details. Record assumptions; keep unconfirmed integration capabilities disabled for production.
3. Define inputs, scope checks, state transitions and externally observable success/failure before coding.
4. Implement one reviewable slice with relevant migration/contract/UI updates. Do not scaffold unrelated features.
5. Verify the affected behavior, including failure/race paths for inventory writes and restricted roles for financial changes.
6. Update context/decisions where necessary; report what works, commands/results, and blockers accurately.

## Verification by change

| Change | Evidence |
|---|---|
| Allocation/state transition | Real PostgreSQL conflict, rollback, replay and read-after-write checks |
| Identity/finance permissions | Unauthorized API calls and response-field projections |
| Partner serialization | Supplied-schema fixtures and provider error/replay examples |
| Config/catalog | Two-property isolation, validation and effective-version behavior |
| Worker | Redelivery/restart and stale-event ownership checks |
| UI | Relevant interactions and restricted-role payload inspection |
| Deployment | Build/restart/config checks; restore/load checks before production |
| Instructions/docs | File links, scope coverage, stale requirements and estimate consistency |

Bootstrap should add reproducible package scripts/lockfile and document exact local setup. Once scripts exist, use them; do not prescribe a nonexistent test command now.

## Task handoff format

- Task and affected modules.
- Resulting behavior and contract/schema changes.
- Verification actually performed.
- Remaining unknowns or production dependencies.
- Documentation/decision updates.

Do not mark partner certification complete based solely on local mocked tests. Do not run load generators or compilation workloads on production.
