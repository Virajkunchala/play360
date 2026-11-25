# PostgreSQL schema and migrations

Own migrations, scoped repositories, transactions and test seeds. Constraints enforce tenant/property/resource relationships, external identity uniqueness and one active allocation per native cell. Stable consistent lock order; explicit bounded pools.

Use staff_memberships for permissions to avoid confusion with customer membership. Preserve financial/idempotency history. Effective grid changes cannot introduce overlapping cells. Money uses minor units; timestamps retain business timezone/date semantics.

Migrations are reviewed, forward-compatible where possible and tested against populated fixtures. Do not reset/delete user data to resolve migration errors. Two properties use different seed settings; first-property counts are data only. Do not claim remote backend writes are covered by local SQL atomicity.
