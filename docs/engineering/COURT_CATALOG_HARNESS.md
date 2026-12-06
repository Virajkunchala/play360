# Sport and court setup

In Courts, an owner adds a sport to the selected property, then selects it to add a physical court or table. The organization super-admin and developer accounts use their owner permissions here. Managers retain their existing hours controls.

- A sport can exist before its first court. Sport names are normalized to the existing lowercase sport keys, for example Table Tennis becomes `table_tennis`. Existing resource sports remain selectable, including sports added by fixture or onboarding tools.
- Creating a court assigns a stable Play360 resource ID and saves its display code, sport and initial operating schedule together. Codes are unique per property. Validate that the hours divide evenly into native slots. The calendar uses the shared inventory engine. Configure walk-in rates in Pricing & plans.
- Display the Play360 resource ID beside the current environment's partner court IDs in Courts. Playo and KheloMore continue to resolve their own external court IDs through existing mapping records. A new physical court needs its own mapping before it appears on a partner channel. Renaming a display code preserves its mapping. Mapping creation remains part of partner onboarding.
- Use live staff and property checks for each write. Additions are audited. Existing courts, schedules, bookings and mapping records carry forward.

Apply migration 032 and restart the API. Verify scope, input validation, shared inventory, pricing and partner IDs with the schedules integration suite.
