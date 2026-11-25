# My transactions

Receptionists and owners/managers can view their own goods sales and equipment issues, filtered by entry date in IST. Identity is always the authenticated user; no caller-supplied staff ID. Include all return states for their rental issues. The existing property-wide outstanding-rental list stays available for operational returns.

Plan: add a bounded property/environment/actor-scoped read endpoint; project item, quantity, snapshotted charge and rental return state; join recorded collection receipts without exposing other staff identities, UPI references or purchase costs; add a staff sidebar screen; verify real PostgreSQL scope and mobile layout. No writes, migrations or accounting changes.

Payment state is unknown for legacy sources with neither a collection-window ID nor a receipt. Do not infer these records are unpaid. Net paid sums collections minus refunds/corrections, separately from charge. Returned equipment still carries its original charge. Max366-day range,500 rows; ask for shorter dates if exceeded. No unrestricted history/finance grants.
