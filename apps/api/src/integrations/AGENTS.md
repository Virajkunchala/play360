# Provider adapters

Read original partner specs and collection before changing wire behavior. Keep protocol differences here; core services must not branch on provider names. Define adapter capabilities/version in registry and property-specific integration instances.

Both initial providers call hosted Play360 APIs. Do not invent outbound APIs, webhook delivery or selling-price lookup. Keep credential/resource mappings and external refs correctly scoped; refs may repeat across distinct authorized integrations.

Unknown protocol choices go in context/decision records and block only affected production enablement, not independent development. Tests verify exact payloads, errors, types, all-or-nothing semantics and authorization.
