# Play360 API handoff for Playo developers

Play360 API v1 · 6 December 2026 · Integration review. Play360 hosts the inbound endpoints for Playo.

## Connection and access

| Environment | Base URL |
|---|---|
| Production | `https://app.play360.in/integrations/playo/v1` |
| Sandbox / UAT | `https://sandbox.play360.in/integrations/playo/v1` |

Use these URLs once Play360 confirms the `/v1` deployment in the relevant environment. Production booking access requires Play360 activation. Play360 will confirm the permitted mappings and flow and provide a scoped API key privately for each environment.

Append the endpoint paths below to this base URL. Play360's `/v1` implements Playo's External Venue Integration API specification v2.0.

Headers:
```http
X-API-Key: <privately-issued-key>
Accept: application/json
Content-Type: application/json
```
Content-Type is needed for request bodies. HTTPS is required for deployment. Static provider/property/environment/permission-scoped keys are used; no OAuth/token exchange. Separate test/live credentials are a Play360 deployment choice, not an explicit requirement in the supplied Playo material. Keys issued for one Play360 environment cannot authenticate in another. A key can expire if configured, otherwise it lasts until revoked. Rotation uses an agreed overlap while Playo changes to the new key, followed by old-key revocation.

Current sandbox per-key limit: 20 requests/second across endpoints in fixed-second windows;429 includes `Retry-After: 1`. Authentication admission can also return 429. This is a current sandbox policy, not a negotiated Playo SLA. Do not log API keys or raw customer/payment payloads.

## Speed Badminton Academy mapping

The table uses the IDs from the venue's sandbox mapping export. Play360 will confirm the enabled production courts and proposed reservation-and-confirmation flow before activation.

**Venue ID** `10000000-0000-4000-8000-000000000001` · **Timezone** `Asia/Kolkata`

| Sport ID | Court ID | Court name |
|---|---|---|
| `badminton` | `badminton-1` | COURT-1 |
| `badminton` | `badminton-2` | COURT-2 |
| `badminton` | `badminton-3` | COURT-3 |
| `badminton` | `badminton-4` | COURT-4 |
| `cricket` | `cricket-1` | TURF |
| `table_tennis` | `table_tennis-1` | TT01 |
| `snooker` | `snooker-1` | ENGLISH -220 |
| `snooker` | `snooker-2` | SEMIENG B1 |
| `snooker` | `snooker-3` | SEMIENG B2 |
| `snooker` | `snooker-4` | SEMIENG B3 |
| `snooker` | `snooker-5` | 8 BALL POOL-RED |
| `snooker` | `snooker-6` | 8 BALL POOL-BLUE |

The examples use the venue ID and `badminton-1`. The dates, times, amounts, customer details and transaction IDs are test examples. Query availability for the date and slot you want, and use the IDs returned by your own calls for confirmation, mapping and cancellation.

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

### GET /availability

```http
GET https://app.play360.in/integrations/playo/v1/availability?venue_id=10000000-0000-4000-8000-000000000001&sport_id=badminton&date=2026-12-12
```

All three query fields are required. Venue and sport IDs are key-scoped. The HTTP 200 example shows an abbreviated grid.

```json
{
  "courts": [
    {
      "courtId": "badminton-1",
      "courtName": "COURT-1",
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

```http
POST https://app.play360.in/integrations/playo/v1/order/create
```

Use this request for a connection configured for reservations.

```json
{
  "venueId": "10000000-0000-4000-8000-000000000001",
  "userName": "Test Customer",
  "userMobile": "9999999999",
  "userEmail": "playo@playo.co",
  "orders": [
    {
      "playoOrderId": "PLAYO-ORDER-100001",
      "courtId": "badminton-1",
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
      "externalOrderId": "PO-23c5a00d-f315-4426-9a77-0d2b778a4356",
      "playoOrderId": "PLAYO-ORDER-100001"
    }
  ],
  "requestStatus": "1",
  "message": "Success"
}
```
The batch reserves all entries or none. Reservation duration must be explicitly agreed/configured. Repeating the same order entries returns the same identities and does not extend expiry. A replay cannot revive an expired or cancelled reservation. Response has no hold-expiry field; use the agreed policy and server rejection as authority.

### POST /order/confirm

```http
POST https://app.play360.in/integrations/playo/v1/order/confirm
```

Send Play360 reservation IDs returned by order-create, not Playo order IDs:

```json
{
  "orderIds": [
    "PO-23c5a00d-f315-4426-9a77-0d2b778a4356"
  ]
}
```
Response:

```json
{
  "bookingIds": [
    {
      "externalBookingId": "PB-23c5a00d-f315-4426-9a77-0d2b778a4356",
      "playoOrderId": "PLAYO-ORDER-100001"
    }
  ],
  "requestStatus": "1",
  "message": "Success"
}
```
All entries confirm or none. Expired/cancelled reservations cannot confirm. Valid confirmation retries retain the original booking IDs.

### POST /order/cancel

```http
POST https://app.play360.in/integrations/playo/v1/order/cancel
```

Send the Play360 reservation ID returned by order-create. For a confirmed booking, this is an alternative to the booking-cancellation example below.

```json
{
  "orderIds": [
    "PO-23c5a00d-f315-4426-9a77-0d2b778a4356"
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

```http
POST https://app.play360.in/integrations/playo/v1/booking/create
```

Use this endpoint only when Play360 configures the connection for direct booking. Required top-level fields are `venueId`, `userName` and `bookings`. Entry fields match order creation except `playoOrderId` must be a nonnegative integer up to `9007199254740991` and optional nonnegative `clubDiscount` is accepted. Response IDs use strings.

```json
{
  "venueId": "10000000-0000-4000-8000-000000000001",
  "userName": "Test Customer",
  "userMobile": "9999999999",
  "userEmail": "playo@playo.co",
  "bookings": [
    {
      "playoOrderId": 100003,
      "courtId": "badminton-1",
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
      "externalBookingId": "PB-c5714337-0b08-4153-8beb-7fdf64c21a3e",
      "playoOrderId": "100003"
    }
  ],
  "requestStatus": "1",
  "message": "Success"
}
```
All entries commit or none. IDs above JavaScript's safe-integer boundary are rejected rather than rounded. Supply the exact documented integer type; order-flow string IDs and direct-flow integer IDs are intentionally different.

### POST /booking/cancel

```http
POST https://app.play360.in/integrations/playo/v1/booking/cancel
```

Send the original Playo order reference as a string and the matching Play360 booking ID. This example uses the booking returned by order confirmation. For direct booking, use the string `playoOrderId` from the create response.

```json
{
  "bookingIds": [
    {
      "playoOrderId": "PLAYO-ORDER-100001",
      "externalBookingId": "PB-23c5a00d-f315-4426-9a77-0d2b778a4356",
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

```http
POST https://app.play360.in/integrations/playo/v1/booking/map
```

Send the Play360 booking ID from confirmation or direct creation along with the Playo booking ID.

```json
{
  "bookingIds": [
    {
      "externalBookingId": "PB-23c5a00d-f315-4426-9a77-0d2b778a4356",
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

Confirm enabled courts, credentials, booking flow, reservation expiry, omitted end-time policy, retry timing and cancellation recovery during UAT. Play360 will confirm the production activation date after UAT.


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
