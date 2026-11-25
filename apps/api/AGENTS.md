# Backend instructions

Keep controllers thin: authenticate/authorize, validate DTOs, invoke canonical services, serialize permitted outputs. Domain operations are shared by provider and internal routes. Provider transport details belong in adapters.

Use explicit transaction ownership; nested services reuse the caller's transaction where required. No remote HTTP inside a managed inventory transaction. Return success after commit.

Staff endpoints use session/user permissions; provider endpoints use integration credentials. Never share unrestricted ORM entities as response DTOs. Config, tenancy and capability checks happen server-side. Add bounded pagination/request-size limits and masked structured errors. Choose actual supported package versions during bootstrap and commit a lockfile.
