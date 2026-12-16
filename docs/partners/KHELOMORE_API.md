# Play360 API handoff for KheloMore developers

Play360 API v1 · 6 December 2026 · Integration review. Play360 hosts the inbound endpoints for KheloMore.

## Connection details

| Environment | Base URL |
|---|---|
| Production | `https://app.play360.in/integrations/khelomore/v1` |
| Sandbox / UAT | `https://sandbox.play360.in/integrations/khelomore/v1` |

Production booking access requires Play360 activation. Play360 will confirm the permitted mappings and provide a scoped API key privately for each environment.

The supplied specification's `/v1/...` endpoints are exposed under this provider prefix. For example `/v1/bookings` becomes `/integrations/khelomore/v1/bookings`. Configure the complete base URL; do not append another `/v1`.

Headers on every request:
```http
X-Api-Key: <privately-issued-key>
Accept: application/json
Content-Type: application/json
```
Content-Type is needed for JSON bodies. HTTPS/TLS 1.2 or higher is required for deployment. Static API keys are used; there is no OAuth/token endpoint. Keys are provider/property/permission/environment scoped. Separate sandbox and production keys are required. A key may have an expiry; otherwise it lasts until revoked. Rotation uses a new key, agreed overlap and revocation after switchover. Any IP allowlist is additional to key authentication.

## Speed Badminton Academy mapping

The table uses the IDs from the venue's sandbox mapping export. Play360 will confirm which courts are enabled for KheloMore in production before activation.

**Venue ID** `10000000-0000-4000-8000-000000000001` · **Timezone** `Asia/Kolkata`

| Court ID | Court name | Sport |
|---|---|---|
| `badminton-1` | COURT-1 | `badminton` |
| `badminton-2` | COURT-2 | `badminton` |
| `badminton-3` | COURT-3 | `badminton` |
| `badminton-4` | COURT-4 | `badminton` |
| `cricket-1` | TURF | `cricket` |
| `table_tennis-1` | TT01 | `table_tennis` |
| `snooker-1` | ENGLISH -220 | `snooker` |
| `snooker-2` | SEMIENG B1 | `snooker` |
| `snooker-3` | SEMIENG B2 | `snooker` |
| `snooker-4` | SEMIENG B3 | `snooker` |
| `snooker-5` | 8 BALL POOL-RED | `snooker` |
| `snooker-6` | 8 BALL POOL-BLUE | `snooker` |

The examples use the venue ID and `badminton-1`. The dates, times, prices, customer details and transaction IDs are test examples. Use `GET /venues` for enabled courts and query availability for the actual date, times and prices. Use the IDs returned by your own create or block request for follow-up calls.

## Common rules

- JSON uses snake_case. Unknown fields are ignored; do not depend on them being saved or echoed.
- Dates: `YYYY-MM-DD`; times: `HH:mm`, in `Asia/Kolkata` (IST). Midnight end `00:00` means the end of the stated date. Split overnight ranges across dates.
- Grids/hours are venue/court configuration, not necessarily 60-minute or 24-hour operation. Slot boundaries must align with the configured grid. Date/horizon validation applies.
- Amounts are JSON numbers in INR with at most 2 decimal places; no negative values. The supplied contract requires tax-inclusive amounts; configured prices must include taxes. This API does not return a separate tax calculation. Availability prices are per native slot; use the price returned for the requested date and time.
- Opaque venue/court/reference IDs:1-64 characters. Booking IDs returned by Play360: at most 36; block IDs: at most 20. Preserve IDs exactly.
- JSON body limit: 65,536 bytes (64KB). Arrays in booking/block/release bodies:1-100 entries. Oversized KheloMore bodies return `400 BAD_REQUEST`. A booking batch must not be split automatically if that changes its all-or-nothing meaning.
- Current sandbox per-key limit: 20 requests per second in fixed-second windows, shared across endpoints. `429` includes `Retry-After: 1`. Authentication admission can also return 429. This is not a promised production capacity or negotiated SLA.
- Availability is a snapshot. Only a successful committed booking response confirms inventory; recheck availability after conflicts.

## Endpoints

| Method | Relative path | Purpose | Success |
|---|---|---|---|
| GET | `/venues` | Discover permitted venue/court IDs |200|
| GET | `/venues/{venue_id}/availability` | Read native slots and available prices |200|
| POST | `/bookings` | Create an entire confirmed booking |201 new /200 replay|
| POST | `/bookings/{km_booking_ref}/cancel` | Cancel the whole booking |200|
| POST | `/blocks` | Block requested ranges, per-range results |200 if any succeeds|
| POST | `/blocks/release` | Release owned blocks |200|

### GET /venues

```http
GET https://app.play360.in/integrations/khelomore/v1/venues
```

No body or query is needed. The HTTP 200 example shows one court from the permitted mapping.

```json
{
  "venues": [
    {
      "venue_id": "10000000-0000-4000-8000-000000000001",
      "name": "Speed Badminton Academy",
      "timezone": "Asia/Kolkata",
      "courts": [
        {
          "court_id": "badminton-1",
          "name": "COURT-1",
          "sport": "badminton",
          "slot_minutes": 60,
          "opening_time": "06:00",
          "closing_time": "23:00",
          "active": true
        }
      ]
    }
  ]
}
```
`active` indicates court availability for new bookings, not whether every slot is free. Opening/closing times are that court's operating schedule; equal midnight opening/closing can represent a full day. Use returned IDs, not court display names. Multi-sport court representation needs agreement before onboarding such courts.

### GET /venues/{venue_id}/availability

```http
GET https://app.play360.in/integrations/khelomore/v1/venues/10000000-0000-4000-8000-000000000001/availability?date=2026-12-12&court_ids=badminton-1
```

`date` is required. `court_ids` is optional and comma-separated. Omit it for all mapped courts. Unknown requested courts are rejected. The example shows an abbreviated HTTP 200 response.

```json
{
  "venue_id": "10000000-0000-4000-8000-000000000001",
  "date": "2026-12-12",
  "courts": [
    {
      "court_id": "badminton-1",
      "slot_minutes": 60,
      "slots": [
        {
          "start_time": "08:00",
          "end_time": "09:00",
          "status": "available",
          "price": 600
        },
        {
          "start_time": "09:00",
          "end_time": "10:00",
          "status": "booked",
          "held_by": "khelomore",
          "khelomore_ref": "KM-58214"
        }
      ]
    }
  ]
}
```
This example is abbreviated; actual responses contain the native grid. Status values include `available`, `booked`, `blocked`, `closed`. `price` is returned for available slots only. Held reservations appear blocked. Booked/blocked slots use `held_by: khelomore` for this connection's allocations, otherwise `partner`; this connection's rows include `khelomore_ref`. Closed slots can omit ownership.

### POST /bookings

```http
POST https://app.play360.in/integrations/khelomore/v1/bookings
```

KheloMore submits this JSON after collecting payment.

```json
{
  "km_booking_ref": "KM-58213",
  "venue_id": "10000000-0000-4000-8000-000000000001",
  "slots": [
    {
      "court_id": "badminton-1",
      "date": "2026-12-12",
      "start_time": "08:00",
      "end_time": "09:00"
    }
  ],
  "customer": {
    "name": "Test Customer",
    "mobile": "+919999999999",
    "email": "test@example.com"
  },
  "payment": {
    "collected_by": "khelomore",
    "amount": 600,
    "currency": "INR"
  }
}
```
| Field | Required | Rules |
|---|---|---|
|`km_booking_ref`|Yes|KheloMore reference; durable idempotency key|
|`venue_id`|Yes|Mapped venue permitted by the key|
|`slots`|Yes|1-100 court/date/time ranges; all booked together or none|
|`customer.name`|Yes|1-200 characters|
|`customer.mobile`|Yes|International format with `+` and 8–15 digits, starting with a nonzero country-code digit|
|`customer.email`|No|Valid email, at most 254 characters; null accepted|
|`payment.collected_by`|Yes|Must be `khelomore`|
|`payment.amount`|Yes|Nonnegative INR amount collected by KheloMore|
|`payment.currency`|No|Omitted defaults to `INR`; explicit value must be `INR`, not null/empty|

Success, HTTP 201:

```json
{
  "status": "confirmed",
  "km_booking_ref": "KM-58213",
  "partner_booking_id": "6fcaed89-749d-4ecf-a2ef-c942eb504038",
  "slots": [
    {
      "court_id": "badminton-1",
      "date": "2026-12-12",
      "start_time": "08:00",
      "end_time": "09:00",
      "partner_slot_booking_id": "6fcaed89-749d-4ecf-a2ef-c942eb504038-1"
    }
  ]
}
```
The response confirms allocation, not payment collection by Play360. No amount/add-on breakdown is returned in this receipt. A difference between submitted payment and configured availability price alone does not reject the booking.

Retrying the same reference and slots for a confirmed booking returns HTTP 200 with the original body and IDs, including when the slot order changes. Play360 retains the original customer and payment details. Different slots for an existing booking return `409 IDEMPOTENCY_CONFLICT`. An identical replay of a cancelled booking or a create after a recorded early cancellation returns `409 BOOKING_CANCELLED`. Reuse the original reference after a timeout because the first request may have committed.

Conflict example, HTTP 409:

```json
{
  "error": {
    "code": "SLOT_UNAVAILABLE",
    "message": "One or more slots are not available",
    "details": {
      "unavailable_slots": [
        {
          "court_id": "badminton-1",
          "date": "2026-12-12",
          "start_time": "08:00",
          "end_time": "09:00",
          "status": "booked",
          "held_by": "partner"
        }
      ]
    }
  }
}
```
No requested slot is booked on a batch conflict. Check explicit `status: confirmed`; a connection failure is not proof that no booking exists. There is no booking-status GET endpoint in this supplied contract; use agreed retry/cancellation handling.

### POST /bookings/{km_booking_ref}/cancel

```http
POST https://app.play360.in/integrations/khelomore/v1/bookings/KM-58213/cancel
```

Use a URL-encoded original KheloMore reference. Optional `reason` accepts up to 1000 characters or null. Request body (or send `{}`):

```json
{
  "reason": "Customer cancelled through KheloMore"
}
```

Response HTTP 200:

```json
{
  "status": "cancelled",
  "km_booking_ref": "KM-58213",
  "partner_booking_id": "6fcaed89-749d-4ecf-a2ef-c942eb504038"
}
```
Cancels all ranges of the booking and releases its allocations. Repeat cancellation returns the same cancelled identity. KheloMore handles any customer refund.

For an unknown reference, Play360 records cancellation for the venues permitted by the caller's key and returns `404 BOOKING_NOT_FOUND` after the record commits. A repeated cancel for that unknown reference still returns `404`. A later create for the same reference and a recorded venue returns `409 BOOKING_CANCELLED`, leaving the slot status as it was.

### POST /blocks

```http
POST https://app.play360.in/integrations/khelomore/v1/blocks
```

The example blocks the 10:00–11:00 slot separately from the earlier booking example.

```json
{
  "venue_id": "10000000-0000-4000-8000-000000000001",
  "reason": "Blocked from KheloMore",
  "slots": [
    {
      "court_id": "badminton-1",
      "date": "2026-12-12",
      "start_time": "10:00",
      "end_time": "11:00"
    }
  ]
}
```
Each original range is indivisible, including multi-cell ranges. Different ranges in one block request may succeed or fail independently; results retain request order. Example successful result:

```json
{
  "slots": [
    {
      "court_id": "badminton-1",
      "date": "2026-12-12",
      "start_time": "10:00",
      "end_time": "11:00",
      "result": "blocked",
      "block_id": "1f4bca284e2db2d983"
    }
  ]
}
```
The following HTTP 200 example corresponds to a request containing two slot ranges.

```json
{
  "slots": [
    {
      "court_id": "badminton-1",
      "date": "2026-12-12",
      "start_time": "10:00",
      "end_time": "11:00",
      "result": "blocked",
      "block_id": "1f4bca284e2db2d983"
    },
    {
      "court_id": "badminton-1",
      "date": "2026-12-12",
      "start_time": "11:00",
      "end_time": "12:00",
      "result": "unavailable",
      "status": "booked",
      "held_by": "partner"
    }
  ]
}
```

An unavailable entry uses `result: unavailable` plus its slot range, `status` and `held_by`. If all ranges are unavailable, HTTP 409 `SLOT_UNAVAILABLE` is returned with `error.details.unavailable_slots`. Existing identical owned blocks return their original block ID while active. Do not treat this endpoint as an atomic booking batch.

### POST /blocks/release

```http
POST https://app.play360.in/integrations/khelomore/v1/blocks/release
```

Send the venue and original blocked range with the returned block ID when available.

```json
{
  "venue_id": "10000000-0000-4000-8000-000000000001",
  "slots": [
    {
      "court_id": "badminton-1",
      "date": "2026-12-12",
      "start_time": "10:00",
      "end_time": "11:00",
      "block_id": "1f4bca284e2db2d983"
    }
  ]
}
```
`block_id` is optional (null accepted); when provided it takes precedence over matching the range identity. Venue/court/date/time fields are still required and validated. Without an ID, the exact original range is matched. Only this integration's owned blocks can be released, never bookings or another connection's blocks. Response:

```json
{
  "status": "released",
  "released": 1,
  "not_found": 0
}
```
`released` counts distinct owned blocks transitioned to released. `not_found` is the number of submitted entries minus that count. Avoid duplicate release entries for the same block. Repeating release leaves inventory unchanged and reports entries as `not_found`.

## Error contract

Typical envelope:

```json
{
  "error": {
    "code": "BAD_REQUEST",
    "message": "bad request"
  }
}
```
| HTTP | Code examples | Meaning |
|---|---|---|
|400|`BAD_REQUEST`|Malformed fields/JSON or body limit exceeded|
|401|`UNAUTHORIZED`|Missing/invalid/revoked/expired key|
|403|`FORBIDDEN`|Wrong provider or insufficient permission/scope|
|404|`VENUE_NOT_FOUND`, `COURT_NOT_FOUND`, `BOOKING_NOT_FOUND`|Unknown or inaccessible mapped identity|
|409|`SLOT_UNAVAILABLE`, `IDEMPOTENCY_CONFLICT`, `BOOKING_CANCELLED`|Inventory or reference-state conflict|
|422|`INVALID_SLOT`|Invalid date, range, grid or booking horizon|
|429|`RATE_LIMITED`|Throttle; respect Retry-After|
|503|`INTERNAL_ERROR`|Service/configuration unavailable; no success can be assumed|

Confirm any additional domain error codes encountered during UAT. Do not parse human-readable messages as stable machine codes. Keep API keys and customer payloads out of diagnostic logs/support messages.

## Additional requirements from KheloMore's supplied specification

These are partner expectations to verify and agree during onboarding, not claims of completed production certification:

| Requirement | Supplied expectation / current position |
|---|---|
|Client hard timeouts|20-second connect and 30-second read limits; timeout is a failed call, not proof of no commit|
|Full-venue availability|One date/all courts in one response; p95<=1.5 seconds, p99<=3 seconds|
|Create/cancel/block/release|p95<=3 seconds|
|Throughput|At least 10 requests/second per key; current sandbox limiter allows 20, subject to admission and capacity|
|Monthly uptime|At least 99.5%; not yet measured or agreed as a production service commitment|
|Planned maintenance|Notify KheloMore at least 48 hours beforehand; contact/process must be assigned|
|Incidents|Notify the assigned KheloMore contact promptly when bookings are affected|
|Reference retention|Preserve km_booking_ref uniqueness at least 90 days; current implementation has no automatic booking-reference purge|
|Sandbox|Exchange assigned URL/key/mappings and provide at least one venue with two courts for certification|
|Pricing|Tax-inclusive INR; use the price returned by availability|

Read-only discovery/availability have no JSON body. Booking/cancel/block/release request fields, optional fields and success responses are given above; all non-2xx responses use the common error envelope. Read-after-create must show the committed allocation; after cancellation, read availability again to check whether the slot is bookable.

## Before production activation

Confirm enabled courts, credentials, rate and timeout expectations, replay and cancellation ordering, overlapping blocks and releases, and unavailable-slot status during UAT. Play360 will confirm the production activation date after UAT.
