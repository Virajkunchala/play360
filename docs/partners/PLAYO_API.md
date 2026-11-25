# Play360 API handoff for Playo developers

Version: implementation review 5 November 2026. Status: sandbox/UAT handoff draft; not production-certified. Covers only the Playo inbound API. Play360 hosts these endpoints; Playo calls them.

## Connection and access

Play360 will privately provide the agreed API URL, API key, venue/sport/court mapping and selected flow. Play360 proposes separate test and live URLs/keys; confirm with Playo how each will be configured before exchanging credentials. No live origin/key is embedded in this document. Example IDs and dates are illustrative, not active records.

Base URL: `https://<assigned-host>/integrations/playo`

Paths below are appended directly. This implementation does not add a `/v2` URL segment; version2 refers to the supplied integration contract.

Headers:
```http
X-API-Key: <privately-issued-key>
Accept: application/json
Content-Type: application/json
```
Content-Type is needed for request bodies. HTTPS is required for deployment. Static provider/property/environment/permission-scoped keys are used; no OAuth/token exchange. Separate test/live credentials are a Play360 deployment choice, not an explicit requirement in the supplied Playo material. Keys issued for one Play360 environment cannot authenticate in another. A key can expire if configured, otherwise it lasts until revoked. Rotation uses an agreed overlap while Playo changes to the new key, followed by old-key revocation.

Current sandbox per-key limit: 20 requests/second across endpoints in fixed-second windows;429 includes `Retry-After: 1`. Authentication admission can also return 429. This is a current sandbox policy, not a negotiated Playo SLA. Do not log API keys or raw customer/payment payloads.

## IDs, times and money

| Field | Owner / meaning | Type |
|---|---|---|
|`venueId`, `courtId`|Play360-exposed IDs agreed during onboarding|string,1-64 characters|
|`sport_id`|Mapped sport ID used in availability|string,1-64 characters|
|`playoOrderId`|Playo order-entry identity; idempotency reference|string in order-create; integer in direct-create; string in responses/cancel|
|`externalOrderId`|Play360 reservation identity|string|
|`externalBookingId`|Play360 confirmed booking identity|string|
|`playoBookingId`|Playo booking identity, supplied through optional mapping|string|

These IDs are distinct. Do not exchange an order ID for a booking ID or parse Play360 ID prefixes for meaning. Returned reservation/booking IDs are opaque strings within 64 characters. Playo's mapped booking ID may not exist until `/booking/map` is called.

- Dates use `YYYY-MM-DD`; all times are `HH:mm:ss` in IST (`Asia/Kolkata`). Current supported slot boundaries have seconds `00`; nonzero seconds are rejected.
- End `00:00:00` means the end of the stated date. Split ranges beyond midnight into separate entries/dates. Hours, slot lengths and booking horizon are configured per venue/court; do not assume one-hour slots.
- `endTime` can be omitted or null only if the agreed integration policy permits deriving one native slot. Always supplying it avoids ambiguity.
- Monetary values are nonnegative JSON numbers in INR, with at most 2 decimal places. `price`, `paidAtPlayo` and optional `clubDiscount` are separate facts. Booking success responses do not return an add-on or price breakdown.
- Maximum JSON body 65,536 bytes; arrays1-100 entries. Duplicate IDs or overlapping entries are rejected. Unknown JSON properties are ignored; do not rely on them being saved.
- Exclusive court inventory only. Omit `numTickets`; ticketing is unsupported even though the transport schema has that field. Availability `ticketsAvailable` is 0 and does not indicate capacity.
- `userName` is required,1-200 characters. `userMobile` is optional/null, at most32 characters. `userEmail` is optional/null and must be a valid email if supplied (max 254). Omitted mobile is stored with the generic default; supplied generic contacts are not treated as verified identity.

## Endpoints and flow

| Method | Relative path | Purpose |
|---|---|---|
|GET|`/availability`|Mapped court slot availability|
|POST|`/order/create`|Reserve an order batch|
|POST|`/order/confirm`|Confirm reserved orders|
|POST|`/order/cancel`|Clean up reservations or associated confirmed bookings|
|POST|`/booking/create`|Direct booking batch, only for direct-flow connections|
|POST|`/booking/cancel`|Cancel confirmed bookings and record reported refund facts|
|POST|`/booking/map`|Map Play360 booking IDs to Playo booking IDs|

Order flow: availability -> order/create -> order/confirm -> optional booking/map. Failed/abandoned order cleanup uses order/cancel; the supplied contract requires that order/cancel also cancels associated confirmed bookings. Direct flow: availability -> booking/create -> optional booking/map. Each integration has one enabled creation flow; the wrong creation flow returns `FLOW_NOT_ENABLED`. Existing identities remain eligible for their supported cleanup/mapping operations after a flow setting changes.

Successful responses use HTTP 200 with string `requestStatus: "1"`. Failure uses string `"0"` and a message plus a meaningful HTTP error status. Never treat an HTTP response without explicit success as booking confirmation.

### GET /availability?venue_id=110&sport_id=1&date=2026-12-12

All three query fields are required. Venue/sport IDs are mapped and key-scoped. Response (abbreviated grid):

```json
{
  "courts": [
    {
      "courtId": "313",
      "courtName": "Court 1",
      "slots": [
        {
          "startTime": "08:00:00",
          "endTime": "09:00:00",
          "available": true,
          "ticketsAvailable": 0
        },
        {
          "startTime": "09:00:00",
          "endTime": "10:00:00",
          "available": false,
          "ticketsAvailable": 0
        }
      ]
    }
  ],
  "requestStatus": "1",
  "message": "Success"
}
```
No price field is returned by this availability contract. Only mapped courts for the requested sport are exposed. `available: false` means the slot cannot accept a new booking. Do not infer the reason from this boolean. Availability is a snapshot; final allocation is checked atomically at creation.

### POST /order/create

Order-flow connections only. Request:

```json
{
  "venueId": "110",
  "userName": "Test Customer",
  "userMobile": "9999999999",
  "userEmail": "playo@playo.co",
  "orders": [
    {
      "playoOrderId": "PLAYO-ORDER-100001",
      "courtId": "313",
      "date": "2026-12-12",
      "startTime": "08:00:00",
      "endTime": "09:00:00",
      "price": 600,
      "paidAtPlayo": 600
    }
  ]
}
```
Required top-level fields: `venueId`, `userName`, `orders`. Contacts are optional as above. Each entry requires string `playoOrderId`, `courtId`, `date`, `startTime`, `price`, `paidAtPlayo`; `endTime` follows the agreed policy. Omit `numTickets`. Response:

```json
{
  "orderIds": [
    {
      "externalOrderId": "PO-11111111-1111-4111-8111-111111111111",
      "playoOrderId": "PLAYO-ORDER-100001"
    }
  ],
  "requestStatus": "1",
  "message": "Success"
}
```
The batch reserves all entries or none. Reservation duration must be explicitly agreed/configured. Repeating the same order entries returns the same identities and does not extend expiry. A replay cannot revive an expired or cancelled reservation. Response has no hold-expiry field; use the agreed policy and server rejection as authority.

### POST /order/confirm

Send Play360 reservation IDs returned by order-create, not Playo order IDs:

```json
{
  "orderIds": [
    "PO-11111111-1111-4111-8111-111111111111"
  ]
}
```
Response:

```json
{
  "bookingIds": [
    {
      "externalBookingId": "PB-11111111-1111-4111-8111-111111111111",
      "playoOrderId": "PLAYO-ORDER-100001"
    }
  ],
  "requestStatus": "1",
  "message": "Success"
}
```
All entries confirm or none. Expired/cancelled reservations cannot confirm. Valid confirmation retries retain the original booking IDs.

### POST /order/cancel

Request:

```json
{
  "orderIds": [
    "PO-11111111-1111-4111-8111-111111111111"
  ]
}
```
Response:

```json
{
  "requestStatus": "1",
  "message": "Success"
}
```
Releases the corresponding reservations, or cancels associated confirmed bookings, as required by the supplied contract. Supported repeated cleanup is idempotent and cannot affect another integration/property. Unknown IDs return failure rather than a fabricated success. The operation carries no refund amount and does not invent a customer refund.

### POST /booking/create

Direct-flow connections only. Required top-level fields: `venueId`, `userName`, `bookings`. Entry fields match order creation except `playoOrderId` must be a nonnegative integer <=9007199254740991 and optional nonnegative `clubDiscount` is accepted. Response IDs use strings. Example:

```json
{
  "venueId": "110",
  "userName": "Test Customer",
  "userMobile": "9999999999",
  "userEmail": "playo@playo.co",
  "bookings": [
    {
      "playoOrderId": 100003,
      "courtId": "313",
      "date": "2026-12-12",
      "startTime": "08:00:00",
      "endTime": "09:00:00",
      "price": 600,
      "paidAtPlayo": 600,
      "clubDiscount": 0
    }
  ]
}
```
Response:

```json
{
  "bookingIds": [
    {
      "externalBookingId": "PB-11111111-1111-4111-8111-111111111111",
      "playoOrderId": "100003"
    }
  ],
  "requestStatus": "1",
  "message": "Success"
}
```
All entries commit or none. IDs above JavaScript's safe-integer boundary are rejected rather than rounded. Supply the exact documented integer type; order-flow string IDs and direct-flow integer IDs are intentionally different.

### POST /booking/cancel

Use both the original string Playo order reference and matching Play360 booking ID:

```json
{
  "bookingIds": [
    {
      "playoOrderId": "100003",
      "externalBookingId": "PB-11111111-1111-4111-8111-111111111111",
      "price": 600,
      "refundAtPlayo": 600
    }
  ]
}
```
Response:

```json
{
  "requestStatus": "1",
  "message": "Success"
}
```
All 4 fields are required for each item. Here `price` means the refundable amount, not a replacement for the original booking price. `refundAtPlayo` is a reported refund fact; this endpoint does not initiate money movement. Cancellation releases owned allocations. Identical refund-fact retries are deduplicated; changing refund amounts under the same cancellation identity returns `IDEMPOTENCY_CONFLICT`. A mismatched order/booking pair returns `ID_MAPPING_CONFLICT`.

### POST /booking/map

Request:

```json
{
  "bookingIds": [
    {
      "externalBookingId": "PB-11111111-1111-4111-8111-111111111111",
      "playoBookingId": "PLAYO-BOOKING-900001"
    }
  ]
}
```
Response:

```json
{
  "requestStatus": "1",
  "message": "Success"
}
```
Mapping changes no inventory. Repeating the same mapping succeeds. Mapping a booking to a different existing mapping, or reusing an already mapped Playo booking ID for another booking in the same integration, fails with `ID_MAPPING_CONFLICT`. Scope checks apply to these ID-only operations too.

## Retries, conflicts and failures

Creation identity is scoped to integration + `playoOrderId`. Idempotency compares physical slots and creation kind/flow. Same canonical request returns original IDs. Different ranges under the same identity conflict. Customer/payment metadata is saved once; creation retries do not edit it. Do not use fresh IDs just to retry a lost response. Connection loss does not automatically release a committed booking.

Batches are all-or-nothing. Mixed fresh/terminal entries or a single invalid/conflicting identity do not partially commit. Confirm only on explicit success; do not assume failure means there was no commit when a response was lost. There is no generic booking-status GET endpoint in this supplied contract. Exact retry timing, cancellation recovery and timeout expectations must be agreed with Playo; no fixed partner backoff is invented here. Respect429 Retry-After.

Example failure:

```json
{
  "requestStatus": "0",
  "message": "SLOT_UNAVAILABLE"
}
```
| HTTP | Message examples |
|---|---|
|400|`BAD_REQUEST`|
|401|`UNAUTHORIZED`|
|403|`FORBIDDEN`|
|404|`VENUE_NOT_FOUND`, `COURT_NOT_FOUND`, `SPORT_NOT_FOUND`, `BOOKING_NOT_FOUND`|
|409|`SLOT_UNAVAILABLE`, `IDEMPOTENCY_CONFLICT`, `ID_MAPPING_CONFLICT`, `FLOW_NOT_ENABLED`|
|422|`INVALID_SLOT`, `END_TIME_REQUIRED`, `TICKETING_UNSUPPORTED`|
|429|`RATE_LIMITED`|
|413|`INTERNAL_ERROR` for an oversized body under the current Playo filter; HTTP status identifies size rejection|
|503|`INTERNAL_ERROR` for unavailable infrastructure/configuration or disabled production service|

This describes current transport behavior; agree the exact supported failure/HTTP pairs in UAT. Configuration/domain failures may emit other descriptive message codes. Do not apply the KheloMore error envelope to Playo. An oversized-body error-label refinement for Playo is not silently claimed as implemented.

## Before activation

Confirm actual origins/keys/mappings; per-property flow; reservation expiry and omitted-endTime policy; order identity scope/numeric bounds; timeout/replay/cleanup sequences; refund field meaning; error/HTTP pairs; rate limits and availability response examples. Production remains deliberately disabled until approval. Local latency measurements are not a production SLA. No external certification or live endpoint availability is asserted by this handoff.


## Per-endpoint payload/response checklist

|Endpoint|Request body / query|Success body|Important limitation|
|---|---|---|---|
|GET /availability|venue_id, sport_id, date query; no body|courts array plus requestStatus/message|No price or booking identity in availability|
|POST /order/create|venueId/userName/optional contacts plus orders[]|orderIds[] mappings plus requestStatus/message|String playoOrderId; expiry policy must be agreed|
|POST /order/confirm|orderIds[] of Play360 reservation IDs|bookingIds[] mappings plus requestStatus/message|Does not accept Playo order IDs as reservation IDs|
|POST /order/cancel|orderIds[] of Play360 reservation IDs|requestStatus/message|No refund fields in request or success response|
|POST /booking/create|venueId/userName/optional contacts plus bookings[]|bookingIds[] mappings plus requestStatus/message|Numeric playoOrderId; direct-flow only|
|POST /booking/cancel|bookingIds[] with playoOrderId/externalBookingId/price/refundAtPlayo|requestStatus/message|Refund facts are reported, not paid by this endpoint|
|POST /booking/map|bookingIds[] with externalBookingId/playoBookingId|requestStatus/message|Optional identity mapping; does not change slots|

Each success JSON example appears in its endpoint section. HTTP failure statuses/envelope are shared above, with operation-specific conflicts in the relevant section. The supplied Playo material does not establish a production SLA, fixed retry schedule or approved hold expiry; those remain explicit onboarding decisions. Supported court-booking behavior is documented without claiming support for ticketing.
