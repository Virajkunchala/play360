# KheloMore Venue Partner API — Integration Specification

| | |
|---|---|
| **Version** | 1.0 (draft) |
| **Date** | 2026-09-30 |
| **Audience** | Engineering teams at venue-management / booking-software partners |
| **Owner** | KheloMore Integrations Team — `<contact email provided by KheloMore>` |

---

## 1. Overview

KheloMore sells sports-venue slots (courts, turfs, pitches, lanes) to its customers. When a venue also
runs its own booking software, both systems must agree on which slots are free. Otherwise the same slot
gets sold twice.

This document describes the API that **you (the partner) build and host**. **KheloMore calls it.**
With it, KheloMore can:

1. **Discover** your venues and courts, so both sides can map IDs once during onboarding.
2. **Read availability** for a venue on a given date.
3. **Create a booking** after a KheloMore customer has paid.
4. **Cancel a booking** made through KheloMore.
5. **Block / release slots** that a venue admin has closed on KheloMore (maintenance, offline booking, etc.).

```
┌──────────────┐      HTTPS + API key       ┌───────────────────────┐
│  KheloMore   │  ───────────────────────▶  │  Partner API (you)    │
│  platform    │  ◀───────────────────────  │  /v1/...              │
└──────────────┘        JSON responses      └───────────────────────┘
```

All traffic in v1 goes **from KheloMore to you**. You do not need to call KheloMore.

### 1.1 When KheloMore calls each endpoint

| KheloMore event | Partner endpoint called | Timing |
|---|---|---|
| Onboarding / re-mapping a venue | `GET /v1/venues` | Manual, rare |
| Venue calendar or booking screen needs fresh availability | `GET /v1/venues/{venue_id}/availability` | Synchronous, user is waiting |
| Customer completes payment on KheloMore | `POST /v1/bookings` | Asynchronous, seconds after payment |
| Booking cancelled on KheloMore | `POST /v1/bookings/{km_booking_ref}/cancel` | Asynchronous |
| Venue admin blocks slots on KheloMore | `POST /v1/blocks` | Asynchronous |
| Venue admin unblocks those slots on KheloMore | `POST /v1/blocks/release` | Asynchronous |

### 1.2 Booking flow (happy path and failure)

```mermaid
sequenceDiagram
    participant C as Customer
    participant K as KheloMore
    participant P as Partner API
    C->>K: Select slot
    K->>P: GET /v1/venues/{venue_id}/availability?date=...
    P-->>K: slot status = available
    C->>K: Pay
    K->>P: POST /v1/bookings (km_booking_ref, slots, customer)
    alt status = confirmed
        P-->>K: 201 confirmed + partner_booking_id
        K-->>C: Booking confirmed
    else conflict / error / timeout
        P-->>K: 409 / 4xx / 5xx / no response
        K-->>C: Booking cancelled, refund issued
    end
```

> **Important:** When KheloMore calls `POST /v1/bookings`, the customer **has already paid**. KheloMore
> confirms the booking only if you return an explicit `"status": "confirmed"`. Any other response,
> including a timeout, makes KheloMore cancel and refund the customer. Section 7 describes how to make
> this safe.

---

## 2. Conventions

| Topic | Rule |
|---|---|
| Transport | HTTPS only, TLS 1.2 or higher. |
| Base URL | You host it, for example `https://api.partner.example/khelomore`. Each environment (sandbox, production) has its own base URL. All paths below are relative to it. |
| Versioning | The path is prefixed with `/v1`. Additive changes (new optional fields) do not change the version. Breaking changes use `/v2`, and both versions run in parallel during migration. |
| Format | `Content-Type: application/json; charset=utf-8` for request and response bodies. |
| Field naming | `snake_case`. |
| Unknown fields | **Both sides must ignore unrecognised fields.** Do not reject a request because it contains a new field. KheloMore does the same with your responses. |
| Dates | ISO-8601 calendar date: `YYYY-MM-DD`, for example `2026-10-05`. |
| Times | 24-hour local wall-clock time `HH:mm`, for example `06:00` or `18:30`. **All dates and times are in IST (Asia/Kolkata, UTC+05:30).** Do not send UTC timestamps or offsets in slot times. |
| Midnight | A slot ending at midnight has `end_time: "00:00"`, meaning the end of `date`. A slot may not cross midnight: split it into `23:00–00:00` on day D and `00:00–01:00` on day D+1. |
| Money | Decimal number in INR with at most 2 decimal places, for example `1200.00`. Amounts include all taxes. |
| IDs | Opaque strings. KheloMore never parses your IDs, and you should not parse KheloMore's. Keep your IDs stable for as long as the court or venue exists. |
| Booleans / nulls | Leave out optional fields that have no value, or send `null`. Do not send an empty string `""`. |

### 2.1 ID glossary

| ID | Owner | Meaning | Max length |
|---|---|---|---|
| `venue_id` | Partner | A physical venue (site/complex). | 64 |
| `court_id` | Partner | One bookable unit at a venue: a court, turf, pitch, lane, net, etc. A multi-sport court that is booked as one physical space is **one** `court_id`. | 64 |
| `km_booking_ref` | KheloMore | KheloMore's booking reference. It is the idempotency key for bookings (Section 7). | 64 |
| `partner_booking_id` | Partner | Your ID for a booking created through this API. | **36** |
| `block_id` | Partner | Your ID for one blocked slot. | **20** |

The two partner-generated IDs (`partner_booking_id` and `block_id`) have hard length limits because
KheloMore stores them. Values over the limit are rejected.

---

## 3. Authentication & security

### 3.1 API key

KheloMore sends a static API key that **you issue**. It is sent on every request:

```
X-Api-Key: <key issued by partner>
```

- Issue **separate keys for sandbox and production**.
- One key may cover all venues that KheloMore is allowed to act on. Alternatively, you can issue one key
  per venue. Tell KheloMore which model you use during onboarding.
- Reject a missing or invalid key with `401`.
- A valid key must only be able to see or change venues that are mapped to KheloMore. Return `403` or
  `404` for any other venue.

### 3.2 Key rotation

Rotating a key needs no downtime:

1. You issue a new key.
2. Both the old and new keys stay valid while KheloMore switches over.
3. KheloMore confirms the switch.
4. You revoke the old key.

Agree a maximum overlap window (for example, 7 days).

### 3.3 Network

KheloMore can share its egress IP addresses on request if you want to allowlist them. The API key is
still required.

### 3.4 Data handling

`POST /v1/bookings` carries the customer's name, mobile number and email. Use them only to operate the
booking: check-in, venue contact, and cust omer support. Do not use them for marketing, and do not share
them with anyone else. Mask them in your logs.

---

## 4. Endpoints

### 4.1 `GET /v1/venues` — Discovery

This endpoint lists the venues and courts that KheloMore's key can access. KheloMore uses it during
onboarding to map your IDs to its own. It is not called per booking.

**Response `200`**

```json
{
  "venues": [
    {
      "venue_id": "V-1001",
      "name": "Green Turf Arena — Andheri",
      "address": "Plot 12, Andheri West, Mumbai 400053",
      "timezone": "Asia/Kolkata",
      "courts": [
        {
          "court_id": "C-11",
          "name": "Turf 1 (5-a-side)",
          "sport": "football",
          "slot_minutes": 60,
          "opening_time": "06:00",
          "closing_time": "00:00",
          "active": true
        },
        {
          "court_id": "C-12",
          "name": "Badminton Court A",
          "sport": "badminton",
          "slot_minutes": 30,
          "opening_time": "05:30",
          "closing_time": "23:00",
          "active": true
        }
      ]
    }
  ]
}
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `venues[].venue_id` | string | yes | |
| `venues[].name` | string | yes | |
| `venues[].address` | string | no | |
| `venues[].timezone` | string | yes | Must be `Asia/Kolkata` in v1. |
| `courts[].court_id` | string | yes | |
| `courts[].name` | string | yes | Human-readable. Used only for mapping. |
| `courts[].sport` | string | yes | Lower-case, free text, for example `football`, `cricket`, `badminton`, `pickleball`, `tennis`, `swimming`. |
| `courts[].slot_minutes` | integer | yes | Your native slot length: 30, 60, 90, etc. |
| `courts[].opening_time` / `closing_time` | `HH:mm` | yes | Normal daily hours. A `closing_time` of `00:00` means midnight. |
| `courts[].active` | boolean | yes | `false` means the court cannot be booked. |

---

### 4.2 `GET /v1/venues/{venue_id}/availability` — Availability

This endpoint returns the **complete slot grid** for one venue on one date, with every court's status.
A person is usually waiting on this call, so it must be fast (Section 8).

**Query parameters**

| Param | Required | Notes |
|---|---|---|
| `date` | yes | `YYYY-MM-DD` (IST). |
| `court_ids` | no | Comma-separated. If you leave it out, return **all** courts of the venue. |

**Example**

```
GET /v1/venues/V-1001/availability?date=2026-10-05
X-Api-Key: <key>
```

**Response `200`**

```json
{
  "venue_id": "V-1001",
  "date": "2026-10-05",
  "courts": [
    {
      "court_id": "C-11",
      "slot_minutes": 60,
      "slots": [
        { "start_time": "06:00", "end_time": "07:00", "status": "available", "price": 1200.00 },
        { "start_time": "07:00", "end_time": "08:00", "status": "booked",    "price": 1200.00, "held_by": "partner" },
        { "start_time": "08:00", "end_time": "09:00", "status": "booked",    "price": 1200.00, "held_by": "khelomore", "khelomore_ref": "KM-58213" },
        { "start_time": "09:00", "end_time": "10:00", "status": "blocked",   "price": 1200.00, "held_by": "khelomore", "khelomore_ref": "BLK-771" },
        { "start_time": "10:00", "end_time": "11:00", "status": "blocked",   "price": 1200.00, "held_by": "partner" },
        { "start_time": "11:00", "end_time": "12:00", "status": "closed" }
      ]
    }
  ]
}
```

**Slot fields**

| Field | Type | Required | Notes |
|---|---|---|---|
| `start_time`, `end_time` | `HH:mm` | yes | The slot boundaries. They must match your `slot_minutes` grid. |
| `status` | enum | yes | See the table below. |
| `price` | number | yes when `status = available` | Your rate for this slot in INR, including taxes. |
| `held_by` | enum `partner` \| `khelomore` | yes when `status` is `booked` or `blocked` | Who created the booking or block. |
| `khelomore_ref` | string | yes when `held_by = khelomore` | The `km_booking_ref` or `block_id` that holds this slot. |

**Status values** (closed set)

| `status` | Meaning | KheloMore behaviour |
|---|---|---|
| `available` | Free and bookable right now. | Shown as bookable. |
| `booked` | Booked by a customer (via you or via KheloMore). | Not bookable. |
| `blocked` | Held for a non-booking reason (maintenance, admin hold, KheloMore block). | Not bookable. |
| `closed` | Outside operating hours or the court is shut for the day. | Not bookable. |

**Rules**

1. **Return every slot in operating hours**, not only the free ones. KheloMore treats a missing slot as
   **not bookable**. KheloMore also frees a slot on its side only when you report it `available`, so
   leaving slots out causes inventory to disappear without warning.
2. **Report `held_by` / `khelomore_ref` accurately.** KheloMore uses these fields to tell its own
   bookings and blocks apart from bookings made on your side. Without them, KheloMore cannot reconcile
   correctly.
3. Availability must be **read-your-writes consistent**. After `POST /v1/bookings` or `POST /v1/blocks`
   returns success, the next availability call must show those slots as not available.
4. Unknown `venue_id` → `404`. Date too far in the past or future → `422` (tell KheloMore your booking
   horizon during onboarding).

---

### 4.3 `POST /v1/bookings` — Create booking

This endpoint creates a **confirmed** booking for one or more slots. KheloMore calls it after the
customer has paid.

**Request**

```json
{
  "km_booking_ref": "KM-58213",
  "venue_id": "V-1001",
  "slots": [
    { "court_id": "C-11", "date": "2026-10-05", "start_time": "08:00", "end_time": "09:00" },
    { "court_id": "C-11", "date": "2026-10-05", "start_time": "09:00", "end_time": "10:00" }
  ],
  "customer": {
    "name": "Rahul Sharma",
    "mobile": "+919812345678",
    "email": "rahul@example.com"
  },
  "payment": {
    "collected_by": "khelomore",
    "amount": 2400.00,
    "currency": "INR"
  }
}
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `km_booking_ref` | string | yes | **Idempotency key** (Section 7.1). |
| `venue_id` | string | yes | |
| `slots[]` | array | yes, 1 or more | Each item is one contiguous time range on one court. A range may cover several of your native slots, for example a 60-minute KheloMore slot on a 30-minute grid. The range must start and end on your grid boundaries. |
| `slots[].court_id` | string | yes | |
| `slots[].date` | date | yes | |
| `slots[].start_time`, `end_time` | `HH:mm` | yes | |
| `customer.name` | string | yes | |
| `customer.mobile` | string | yes | E.164 format, for example `+91…`. |
| `customer.email` | string | no | |
| `payment.collected_by` | string | yes | Always `khelomore` in v1. The customer has paid KheloMore; **do not collect payment again at the venue** for this booking. |
| `payment.amount` | number | yes | Total the customer paid for this booking. For your records only; settlement is covered by the commercial agreement. |

**Success response `201`** (or `200` on an idempotent replay, see Section 7.1)

```json
{
  "status": "confirmed",
  "km_booking_ref": "KM-58213",
  "partner_booking_id": "PB-99812",
  "slots": [
    { "court_id": "C-11", "date": "2026-10-05", "start_time": "08:00", "end_time": "09:00", "partner_slot_booking_id": "PB-99812-1" },
    { "court_id": "C-11", "date": "2026-10-05", "start_time": "09:00", "end_time": "10:00", "partner_slot_booking_id": "PB-99812-2" }
  ]
}
```

**Rules**

1. **All-or-nothing.** Either every slot in the request is booked, or none is. Never book part of the
   request. If any slot is unavailable, book nothing and return `409` listing the conflicting slots.
2. The response `status` must be exactly `"confirmed"` for KheloMore to treat the booking as successful.
3. Check availability and create the booking **atomically on your side** (row lock, unique constraint,
   or equivalent), so two channels cannot book the same slot at the same moment.
4. Price differences are **not** a reason to reject. If your price differs from `payment.amount`,
   confirm the booking and resolve the difference through settlement.

**Conflict response `409`**

```json
{
  "error": {
    "code": "SLOT_UNAVAILABLE",
    "message": "One or more slots are not available",
    "details": {
      "unavailable_slots": [
        { "court_id": "C-11", "date": "2026-10-05", "start_time": "09:00", "end_time": "10:00", "status": "booked" }
      ]
    }
  }
}
```

---

### 4.4 `POST /v1/bookings/{km_booking_ref}/cancel` — Cancel booking

This endpoint cancels **the whole booking** identified by KheloMore's reference. It covers every slot
created under that `km_booking_ref`.

**Request**

```json
{ "reason": "customer_cancelled" }
```

| Field | Required | Notes |
|---|---|---|
| `reason` | no | Free text, for example `customer_cancelled`, `venue_cancelled`, `payment_reversed`. |

**Response `200`**

```json
{
  "status": "cancelled",
  "km_booking_ref": "KM-58213",
  "partner_booking_id": "PB-99812"
}
```

**Rules**

1. **Idempotent.** Cancelling a booking that is already cancelled returns `200` with
   `"status": "cancelled"`.
2. **Unknown reference.** If the booking was never created on your side (for example, the create call
   timed out before it reached you), return `404` with code `BOOKING_NOT_FOUND`. KheloMore treats this as
   a successful no-op.
3. After cancellation, the slots must show as `available` in the next availability call, unless another
   booking or block holds them.
4. Refunds to the customer are handled by KheloMore. Do not attempt to refund the customer.

---

### 4.5 `POST /v1/blocks` — Block slots

A venue admin has closed these slots on KheloMore (maintenance, offline booking, private event). You must
mark them as not bookable on your side, so no other channel sells them.

**Request**

```json
{
  "venue_id": "V-1001",
  "reason": "Blocked from KheloMore",
  "slots": [
    { "court_id": "C-12", "date": "2026-10-05", "start_time": "18:00", "end_time": "19:00" },
    { "court_id": "C-12", "date": "2026-10-05", "start_time": "19:00", "end_time": "20:00" }
  ]
}
```

**Response `200`** (returned whenever at least one slot was blocked)

```json
{
  "slots": [
    { "court_id": "C-12", "date": "2026-10-05", "start_time": "18:00", "end_time": "19:00", "result": "blocked", "block_id": "BLK-771" },
    { "court_id": "C-12", "date": "2026-10-05", "start_time": "19:00", "end_time": "20:00", "result": "unavailable", "status": "booked", "held_by": "partner" }
  ]
}
```

| Field | Notes |
|---|---|
| `slots[].result` | `blocked` or `unavailable`. |
| `slots[].block_id` | Required when `result = blocked`. At most **20 characters**. |
| `slots[].status`, `held_by` | Required when `result = unavailable`. They describe what is holding the slot, using the same values as availability. |

**Rules**

1. **Block every slot you can. This is not all-or-nothing.** KheloMore has already closed these slots on
   its side. Any slot you leave free stays sellable on your other channels. If some slots are already
   booked or blocked by someone else, block the rest and report the others as `unavailable`.
2. Return **one result for each** requested slot, in the same order.
3. Return `409 SLOT_UNAVAILABLE` only when **none** of the slots could be blocked.
4. **Idempotent.** Blocking a slot that KheloMore has already blocked returns `result: "blocked"` with
   the existing `block_id`. It is not a conflict.
5. Blocked slots appear in availability as `status: "blocked"`, `held_by: "khelomore"`,
   `khelomore_ref: <block_id>`.

---

### 4.6 `POST /v1/blocks/release` — Release (unblock) slots

This endpoint releases slots that KheloMore blocked earlier. Slots are addressed **by court, date and
time**, the same way they were blocked. KheloMore may also send the `block_id`s it received.

**Request**

```json
{
  "venue_id": "V-1001",
  "slots": [
    { "court_id": "C-12", "date": "2026-10-05", "start_time": "18:00", "end_time": "19:00", "block_id": "BLK-771" }
  ]
}
```

**Response `200`**

```json
{
  "status": "released",
  "released": 1,
  "not_found": 0
}
```

**Rules**

1. **Only release blocks that KheloMore created.** Never release a customer booking, or a block that
   your own staff created, through this endpoint.
2. **Idempotent.** Releasing a slot that is not blocked by KheloMore, or that was already released,
   counts towards `not_found` and still returns `200`.
3. If `block_id` is present, it takes precedence over the time-based match.

---

## 5. Error model

Every non-2xx response uses this shape:

```json
{
  "error": {
    "code": "SLOT_UNAVAILABLE",
    "message": "Human-readable description",
    "details": { }
  }
}
```

| HTTP | `code` | When | What KheloMore does |
|---|---|---|---|
| 400 | `BAD_REQUEST` | Malformed JSON or missing required field | Treated as failure. |
| 401 | `UNAUTHORIZED` | Missing or invalid API key | Treated as failure. |
| 403 | `FORBIDDEN` | Key valid, but the venue is not permitted | Treated as failure. |
| 404 | `VENUE_NOT_FOUND` / `COURT_NOT_FOUND` | Unknown ID | Treated as failure. Mapping is reviewed. |
| 404 | `BOOKING_NOT_FOUND` | Cancel on an unknown `km_booking_ref` | **Treated as success (no-op).** |
| 409 | `SLOT_UNAVAILABLE` | Slot already booked, blocked or closed | Create booking: customer is refunded. Block: logged; the slot stays blocked on KheloMore. |
| 422 | `INVALID_SLOT` | Times not on your grid, slot crosses midnight, date outside booking horizon | Treated as failure. |
| 429 | `RATE_LIMITED` | Too many requests. **Include a `Retry-After` header.** | Backs off. |
| 5xx | `INTERNAL_ERROR` | Anything unexpected | Treated as failure. |

**Do not return `200` with an error inside the body.** The HTTP status must match the outcome.

---

## 6. Slot model & alignment

Many sync problems come from the grids on the two sides not lining up. Agree on these points during
onboarding:

1. **Grid.** Each `court_id` has a fixed `slot_minutes` and fixed daily hours. KheloMore configures the
   matching court with a slot length that is a **whole multiple of your `slot_minutes`**, starting on
   your grid boundaries. A 45-minute KheloMore slot on a 30-minute grid, for example, will not work.
   Example: your
   grid is 30 minutes from 06:00, and KheloMore sells 60-minute slots from 06:00. KheloMore then books
   `06:00–07:00` as one range covering two of your slots.
2. **Changes to grid or hours must be announced in advance.** If you change `slot_minutes`, opening
   hours, or add or remove courts, tell KheloMore **before** the change goes live. A misaligned grid
   shows up as slots silently turning unbookable; it does not show up as an error.
3. **Capacity.** In v1 each `court_id` holds one booking per slot. Shared-capacity inventory (swimming
   lanes sold per head, group classes) is not supported in v1. Raise it during onboarding if you need it. (specifically partial cancellation)

---

## 7. Idempotency & reliability

Networks fail. KheloMore may call the same operation more than once: after a timeout, a retry, or an
operator re-trigger. Your API must give the **same outcome** no matter how many times a request is
repeated.

### 7.1 Booking create is idempotent on `km_booking_ref`

- **First call** with a new `km_booking_ref`: create the booking and return `201`.
- **Repeat call** with the same `km_booking_ref` and the same slots: **do not create a second booking**.
  Return `200` with the **original** response (same `partner_booking_id`).
- **Repeat call** with the same `km_booking_ref` but **different** slots: return `409` with code
  `IDEMPOTENCY_CONFLICT`.
- Keep `km_booking_ref` uniqueness for at least **90 days**. A unique database constraint is the
  recommended way to do this.

### 7.2 The timeout problem

If your booking call takes longer than KheloMore's timeout, the two systems can disagree:

1. You commit the booking, but KheloMore times out.
2. KheloMore refunds the customer.
3. Your side still shows the slot as booked.

Requirements that keep this safe:

- Keep booking creation well within the latency budget (Section 8).
- Make create idempotent (Section 7.1), so a retry returns the original result instead of failing.
- Make cancel idempotent, and return `BOOKING_NOT_FOUND` for unknown references (Section 4.4). A
  cancel for any `km_booking_ref` must be safe to receive at any time, whether or not the booking
  exists on your side.
- Report `held_by: "khelomore"` / `khelomore_ref` in availability. A booking that exists only on your
  side then shows up during reconciliation.

### 7.3 Other operations

| Operation | Idempotency |
|---|---|
| Availability | Read-only. Always safe. |
| Cancel | Repeat returns `200 cancelled`. |
| Block | Repeat on a slot KheloMore already blocked returns the existing `block_id`. |
| Release | Repeat counts towards `not_found` and returns `200`. |

---

## 8. Performance & availability requirements

| Metric | Requirement |
|---|---|
| KheloMore client timeout | **20 s connect, 30 s read** (hard limit; treated as failure) |
| Availability latency | p95 ≤ **1.5 s**, p99 ≤ **3 s** for a full venue, one date |
| Booking create / cancel / block / release latency | p95 ≤ **3 s** |
| Uptime (production) | ≥ **99.5 %** monthly |
| Throughput | At least **10 requests/second** per API key. Above your limit, return `429` with `Retry-After`. Do not drop connections. |
| Planned maintenance | Notify KheloMore at least **48 hours** in advance. |
| Incidents | Tell your KheloMore contact as soon as an outage or data problem affects bookings. |

Availability is called while a person waits on a screen. One availability call must return **all courts
of the venue**, so KheloMore does not have to make one call per court.

---

## 9. Onboarding & go-live

### 9.1 What we exchange

| From partner | From KheloMore |
|---|---|
| Sandbox and production base URLs | Egress IPs (if you want to allowlist) |
| Sandbox and production API keys (sent securely, never over email or chat in plain text) | Test customer details for sandbox |
| `venue_id` / `court_id` list (or discovery access) | The KheloMore venue and court each of your IDs maps to |
| `slot_minutes`, opening hours, booking horizon per court | Confirmation of matching slot configuration |
| Rate limit per key | Expected call volume per venue |
| Technical and escalation contacts | Technical and escalation contacts |

### 9.2 Sandbox

Provide a sandbox with at least one venue and two courts. KheloMore must be able to create and cancel
bookings there freely. It should behave exactly like production: same validation, same errors, same
idempotency.

### 9.3 Certification test cases

KheloMore runs these cases against your sandbox before go-live. They must all pass.

| # | Case | Expected |
|---|---|---|
| 1 | Discovery returns all mapped venues and courts | `200`, IDs stable across calls |
| 2 | Availability for a full day | Every slot in operating hours returned, each with a valid `status` |
| 3 | Availability for an unknown venue | `404 VENUE_NOT_FOUND` |
| 4 | Create a booking for 2 free slots | `201 confirmed`, then both slots show `booked` / `held_by: khelomore` in availability |
| 5 | Repeat case 4 with the same `km_booking_ref` | `200`, same `partner_booking_id`, no second booking |
| 6 | Same `km_booking_ref`, different slots | `409 IDEMPOTENCY_CONFLICT` |
| 7 | Create a booking where 1 of 2 slots is already booked | `409 SLOT_UNAVAILABLE`, **neither** slot booked |
| 8 | Two concurrent creates for the same slot with different refs | Exactly one `201`, the other `409` |
| 9 | Slot times not on the grid (for example `08:15–09:15` on a 60-minute grid) | `422 INVALID_SLOT` |
| 10 | Cancel a confirmed booking | `200 cancelled`, slots become `available` |
| 11 | Cancel the same booking again | `200 cancelled` |
| 12 | Cancel an unknown `km_booking_ref` | `404 BOOKING_NOT_FOUND` |
| 13 | Block 2 free slots | `200`, both `result: blocked`, one `block_id` (≤ 20 characters) each, slots show `blocked` / `held_by: khelomore` |
| 14 | Block the same slots again | `200`, same `block_id`s |
| 15 | Block 2 slots where 1 is booked by a partner-side customer | `200`, the free slot `blocked`, the other `unavailable` / `held_by: partner` |
| 15a | Block 1 slot that is already booked | `409 SLOT_UNAVAILABLE` |
| 16 | Release the blocked slots | `200`, `released: 2`, slots become `available` |
| 17 | Release again | `200`, `released: 0`, `not_found: 2` |
| 18 | Release a slot that your own staff blocked | Not released (`not_found`) |
| 19 | Invalid API key | `401` |
| 20 | Burst above your rate limit | `429` with `Retry-After` |
| 21 | Latency | Availability p95 ≤ 1.5 s over 100 calls |

### 9.4 Go-live checklist

- [ ] All certification cases pass in sandbox.
- [ ] Production API key issued and stored securely by KheloMore.
- [ ] Venue and court ID mapping reviewed and signed off by both sides.
- [ ] Slot length, hours and booking horizon confirmed per court.
- [ ] Escalation contacts exchanged (with an out-of-hours contact).
- [ ] Pilot on one venue for an agreed period before rolling out to the rest.

---

## 10. FAQ

**Can a KheloMore booking be changed (moved to another slot)?**
Not in v1. KheloMore cancels the original booking and creates a new one with a new `km_booking_ref`.

**Can KheloMore cancel only some slots of a booking?**
Not in v1. Cancel always applies to the whole `km_booking_ref`.

**Who handles no-shows and on-site disputes?**
The venue handles them operationally. Contact KheloMore support with the `km_booking_ref`.

**Should we send KheloMore notifications (webhooks) when a slot changes on our side?**
Not required in v1. KheloMore reads availability on demand. Partner-to-KheloMore change notifications
may come in a later version; KheloMore will share a separate spec.

**We already have an API with different paths or field names. Do we have to rebuild it?**
Talk to us first. If your existing API meets the behavioural rules in Sections 4–8 (all-or-nothing
booking, idempotency, full-grid availability, ownership in availability, latency), KheloMore may be able
to adapt to it. The behavioural rules are not negotiable; the exact paths and names are.

---

## 11. Changelog

| Version | Date | Change |
|---|---|---|
| 1.0 (draft) | 2026-09-30 | Initial specification. |
