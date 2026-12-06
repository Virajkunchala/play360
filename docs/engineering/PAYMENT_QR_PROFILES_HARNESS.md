# Configurable UPI QR profiles

## Confirmed first-property setup

The property begins with two editable profiles:

| Profile | Initial mapping |
| --- | --- |
| Badminton QR | Badminton |
| General QR | Snooker, cricket, table tennis, memberships, goods and rentals |

The supplied `Badminton QR.jpeg` and `snooker QR.jpeg` are the initial images. The latter is labelled **General QR** in the product; its source filename is not a business rule.

## Required behaviour

- Owner/manager can create, rename, replace image, enable/disable, delete unused profiles, select a default general profile and map a profile to one or more sports.
- Receptionists cannot configure profiles. When they select UPI or Cash + UPI, the form shows the only eligible QR automatically. If multiple enabled profiles match, staff choose among them.
- Walk-ins use the sport on the price quote, including when paid later. A profile must cover every quoted sport for a direct match. If there is no direct match, use the enabled General QR. Memberships, goods and rentals also use General QR. With enabled profiles but no eligible QR, staff need a mapping before they can record a UPI collection.
- QR choice is required for a non-zero UPI part when profiles exist. Cash-only and Record later require no QR choice.
- Persist the selected profile ID and immutable name/image/mapping snapshot on the payment receipt. Profile edits/deactivation never rewrite past receipts.
- The server derives organization/property/environment, validates that the chosen profile is enabled and belongs to that scope, and enforces mapped sport/default-general eligibility. Browser filtering is not authorization.
- Existing receipts retain null QR provenance. Do not backfill or imply the QR that was used.
- QR images are accepted only as constrained PNG/JPEG data, served only through staff-authorized views, and are not written to source control, logs or public partner endpoints.

## Scope and limits

Open **Collections → UPI QR codes** as the owner or an assigned property manager. Expand the panel, select a PNG or JPEG image up to 500 KB and save the profile. The QR upload route accepts the larger JSON needed for the image. Booking and payment forms contain the QR picker.

This remains staff-recorded UPI collection. Displaying a QR does not verify a transfer, call a bank, create a dynamic amount QR or settle a payment. UPI transaction reference and existing manual bank review remain unchanged.

## Implementation plan

1. Add additive scoped profile/receipt-provenance tables and constraints.
2. Add authorized profile read/write APIs and central receipt validation/snapshotting.
3. Extend UPI payment fields to display/select an applicable profile.
4. Add owner/manager profile administration to Collections and seed no production data.
5. Import the two supplied initial assets only as optional local setup choices.
6. Verify scope, role denial, inactive/mismatched profile rejection, retry identity, immutable snapshots and UI payment selection with real PostgreSQL/browser tests.
