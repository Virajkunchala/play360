# Adapter registry

Register implemented adapters by provider/version with capability manifests. Integration instances hold property mappings/configuration, not global mutable provider state.

Validate required operations against authoritative backend and property modules. New provider requires code/schema fixtures/certification; a flag cannot enable an absent implementation. Test incompatible capabilities, disabled instances and isolation. Avoid provider-specific branching outside adapter wiring.
