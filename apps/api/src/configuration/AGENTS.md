# Configuration

Own typed settings, organization defaults/property overrides, module dependencies and effective versions. Validate before activation; lifecycle is draft -> validated -> active -> superseded. Store actor/effective time.

Snapshot versions on holds/bookings. No hardcoded first-property calendars/rates or arbitrary executable rules. Feature enabled, product entitlement and user permission are distinct checks.

Disabling features preserves reads/cancel/release/expiry for existing records. Inventory authority/grid changes with future commitments require migration. Unknown provider capabilities cannot be enabled through config. Test two properties with different settings and activation failures.
