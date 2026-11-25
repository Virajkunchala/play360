# React property console

Dashboard recent bookings: latest8 confirmed booking operations across service dates, ordered by first confirmation timestamp (creation fallback for legacy direct bookings), with current cancellation status. Exclude unconfirmed/expired holds and maintenance; retries do not create new rows. Read-only staff `/staff/bookings/recent?propertyId=<uuid>&limit=8` rechecks live property/environment scope and excludes cross-property operations. Response contains operational court/time/source/status only, no amounts or customer contacts. Refresh with calendar or manually; future/current service dates offer Show on calendar.

Calendar restriction overlay: Dashboard has Show channel restrictions, unchecked by default; users check it to display the badges. Published channel-policy badges appear on affected mapped native slots without changing physical status or walk-in actions. Slot popup shows reasons, revision and a link to channel rules. District labels distinguish manual pending from staff acknowledgement (never externally verified). Dates/property/refresh replace old results; load errors must not claim no restrictions. Staff-only read endpoint `/staff/properties/:propertyId/channel-availability/calendar-restrictions?date=YYYY-MM-DD` uses canonical salesAllowed and scoped actual integration mappings. No policy, booking or allocation writes are performed by this overlay.

Inline payment refinement: walk-in, goods-sale and rental-issue forms show Cash/UPI/split/Record later. Selected payments commit atomically with allocation/stock/charge under the original source reference; source retries cannot duplicate receipts. Record later leaves an outstanding balance. Purchase/stock-adjustment forms do not collect customer money. Memberships show Cash/UPI fields with full payment required when enabled. When tracking is disabled, selectors remain visible but disabled with an explicit owner/manager activation instruction; no feature is silently enabled.

Collections module added under Finance and the staff Collections screen. Read [PAYMENTS_HARNESS.md](PAYMENTS_HARNESS.md), [implementation plan](PAYMENTS_IMPLEMENTATION_PLAN.md) and [runbook](PAYMENTS_RUNBOOK.md). Property/environment tracking is opt-in via owner/manager; activation windows prevent guessed legacy balances. Cash/UPI/split receipts, outstanding/refund due, explicit bounded refunds/corrections, per-staff totals, daily cash closing/handover and manual UPI statement review are implemented locally. New membership requests require full payment split atomically when enabled. No automatic bank verification, expenses, automatic float carry-forward or marketplace payment recollection.

Reports layout now separates Overview, Partner bookings, Staff activity and Goods & rentals using labelled section navigation. Overview is the default; each report retains its own filters/exports. Daily row details and calculation explanations expand on demand. Do not hide missing-value/provenance warnings or change financial definitions to simplify presentation.

Staff activity report: Reports ? Staff activity provides owner/assigned-manager date/staff/action filtering, grouped totals, walk-in price snapshots, goods quantities/unit amounts/immutable balanceAfter, rental issue/return actors and hourly charges, membership requester/approval state and CSV. Dates are action recording dates in IST. Max 5000 records per period; reduce date range on overflow. Current status is separate from the original action; no cancellation actor or cash receipt is inferred. Apply migration027 and restart API. New membership receipts carry environment provenance; older untagged receipts are excluded with a count. Existing aggregate reports remain unchanged. See STAFF_ACTIVITY_HARNESS.md.

Calendar slot actions now open in an accessible modal dialog instead of a bottom-of-page panel. Keep native focus containment, Escape/Close dismissal, focus restoration, mobile internal scrolling and inline form errors. Disable dismissal while submitting or retaining an ambiguous booking attempt so its original retry identity is preserved. Successful booking closes the dialog and refreshes the calendar.

Form feedback now appears below submit buttons with accessible focus/scroll and field highlighting. A below-minimum walk-in displays the required charge beside its form, not only at the page header; customer inputs remain intact. Quote-load/refresh errors appear inside the selected booking panel. Native required/format messages use the same inline summary instead of browser tooltip-only feedback.

Walk-in conflict messages now identify missing prices, stale quote or occupied slot. Use Refresh quote to preserve customer details when a quote expires. A known rejection unlocks editing; uncertain network failures retain the original retry payload. New Booking targets the current resource filter. Verification: 6 browser cases and 9 real-PostgreSQL pricing cases passed; UI build/typecheck passed. Updated API preview restarted on3100; restart any older3000 API before relying on the new error codes.

Financial activity cards and Reports are available to owners/assigned managers with reporting enabled. Daily charts, source/resource analytics and CSV use the definitions in REPORTS_RUNBOOK.md. They do not infer cash collection, settlement or profit. Refreshing the calendar refreshes its financial indicators; receptionists cannot access the report API or cards.

If sport categories are blank after an update, check that the API process was restarted. An old backend returns 404 for sport-rates; the UI now reports an explicit loading error/retry rather than a false mixed-grid message. Sport rates and membership plans load independently. Genuine mixed-duration warnings appear only for a selected category with differing native grids.

Latest pricing screen uses unique sport categories with weekday/weekend amounts, not a separate price form for every court. Resource labels now use stored tracking codes (BT01, TT01, SN01, CR01). Apply migration 017 and restart API for the category routes/catalog column. Enter actual category prices; none are guessed from the existing court prices.

Verification for category/tracking update: 109 backend regressions, 11 units/typecheck, 3 browser workflows passed; migration 017 applied locally. Preview on 3100 runs updated API. Mixed native durations in a category require configuration before activation; legacy resource rates remain fallback where no category has been configured.

Dashboard label replaces Calendar in navigation. Schedule headers show Court/Table labels above configured sports; available cells are visually quiet but clickable and keyboard-accessible. Visible schedule/validity dates and date-picker display use ordinal long format (10th June 2026), while underlying API/date-input values remain ISO. Resource aliases do not alter inventory IDs or sport assignments. Populated desktop/mobile overflow checks and existing booking/membership browser scenarios pass.

Dashboard now follows the supplied stakeholder HTML: denser four-card summary, compact time/resource table, previous/next date controls, resource filter, right-side actions/status and bottom booking/channel panels. Counts use live calendar data. Booking summary shows actual scheduled ranges instead of fictional customers. Partner metadata requires owner/manager; configured enabled status is distinct from connectivity/certification. Historical date navigation remains limited by the existing calendar API's horizon.

Latest UI skin follows the supplied blue/navy dashboard reference: rounded cards, time-by-resource schedule, resource filter, quick actions and resource status. Mixed native durations retain their real ranges. Summary figures use actual API data; sample screenshot revenue/growth/customer names are not invented. Existing form/role workflows are preserved.

The first console implements staff login/session restore, assigned property selection, dynamic native-slot calendar, single-slot walk-ins, owner/manager maintenance/cancellation, membership enrolment/search/sale/renewal, owner approvals/recurring price changes, local base-rate/plan configuration, staff invitation/role/deactivation and account password/logout controls. Read-only Operations is owner/manager-only via staff-authenticated APIs, not browser service keys.

## Open the built UI

1. Keep PostgreSQL running (`npm run db:local` if needed).
2. Apply migrations with `npm run db:migrate`.
3. Build with `npm run build:all`.
4. Run/restart `npm run dev` or `npm start`.
5. Open http://127.0.0.1:3000/ . UI and API share one origin.

This task built the UI already. A demo owner was created in the local first organization at user request: demo.owner@play360.local. Its random password is in the private ignored `.local/ui-owner-login.json` file. No credentials are embedded in frontend assets/source. Do not use this demo login in production; change its password via Account before real use.

Current session preview is running at http://127.0.0.1:3100/ with matching temporary Origin/PORT overrides because 3000 was already occupied. The existing 3000 process was preserved. The regular instructions above use 3000 after restarting it; no `.env` values were changed for the preview.

Resources, properties, plans and amounts come from authenticated APIs. No local rates or membership plans are silently activated. Owner first uses Pricing & plans to configure local resource rates and explicit membership settings/plans. Selecting an available native slot requests a quote; confirmed status is shown only after successful API response. A below-base membership amount displays pending owner approval, not active validity. Bookings initially cover one selected native slot; multi-range selection UI remains future work.

## Optional hot reload

Run `npm run ui:dev` and open http://127.0.0.1:5173/ . The dev server proxies /staff to localhost:3000. Start the API with STAFF_ORIGIN=http://127.0.0.1:5173 (PowerShell: `$env:STAFF_ORIGIN='http://127.0.0.1:5173'` before `npm run dev`). This overrides `.env` for that terminal. Restore STAFF_ORIGIN=http://127.0.0.1:3000 when using the built API-served console. Use matching hostnames; localhost and 127.0.0.1 are distinct origins. Do not deploy Vite dev server publicly.

## Authentication and privacy

Sessions are HttpOnly cookies; CSRF tokens stay in memory and are refreshed on reload. No API/operations keys are stored in browser storage. Same-origin CSRF refresh accepts either explicit configured Origin or browser Sec-Fetch-Site=same-origin with matching configured host; cross-origin requests remain denied. Staff catalog returns names/grids/module flags without prices/contacts; applicable quote APIs supply current prices.

## Create staff logins without email

Owner/manager Staff screens create active staff logins directly using the existing scoped staff API. Enter the staff email and a temporary password twice, choose the current-property role, then select **Create staff login**. Give the password privately to the person; it is never emailed, displayed after submission, saved by the browser or included in staff lists. The person can change it from Account after signing in. Owners can create managers or receptionists; managers can create receptionists only at their managed property. Owner accounts remain a protected bootstrap/ownership operation, and Operator is not an assignable role in the current staff schema.

Owner/manager administration menus are absent for receptionists; backend permissions remain authoritative. Operations views provide masked health/queue/activity/alerts/reconciliation only. Alert acknowledgement/dead-letter retry still use trusted operations administration, not these browser routes. Historical finance/revenue report APIs are not provided and no fake revenue dashboard is shown.

Mutation forms disable duplicate submission and retain exact reference/body after ambiguous booking/membership errors. Retry the same action before starting a new transaction; navigating away or reloading clears in-memory drafts. Frontend text is escaped by React. No external font/image dependency is required.

## Verification

`npm run ui:build` runs strict UI typecheck and production build. `npm run test:ui` runs real Chrome/real PostgreSQL interactions against isolated fixtures. It uses UI_BROWSER_PATH or the installed Windows Chrome path; unavailable browser/build means tests skip and must not be claimed passed. This suite is intentionally separate from normal backend fixtures to avoid state collisions. `npm run test:local` checks backend regressions and `npm run check` checks types/units.

Browser scenarios cover login, base-rate setup, calendar booking, reload/session restoration, mobile receptionist administration restrictions, membership pending state and owner approval. Ignored `.local/ui-tests/` contains screenshots with synthetic test data. Production accessibility, sustained deployed load and cross-browser testing remain release checks.

Completed verification: 3 real Chrome/PostgreSQL browser scenarios, 108 backend/API regressions, 11 unit tests, backend/UI strict typechecks and production UI build passed. No new migration was required for this UI slice. Demo owner is local only; operational reads are staff-authorized and financial payloads stay restricted.

## Remaining UI scope

Public invitation acceptance/reset-token forms, full staff assignment across properties, paginated large plan/approval lists, inactive plan management, multi-slot booking selection, audit-history screen and owner revenue reports remain later slices. Invitation delivery is not automatically emailed. Membership resource benefits/quotas/suspension/refunds remain backend scope, not implied by selling a membership. Production deployment, HTTPS, partner certification and backup restore remain pending.
## Channel pricing implementation — 14 October 2026

Migration 019 and owner/scoped-manager UI/API now configure independent weekday/weekend rates for walk_in, khelomore and playo. Walk-in resolver filters its channel; KheloMore availability resolves current configured channel rates even for previously generated cells. Existing partner payment/replay and allocation semantics remain unchanged. Playo rates are stored locally with an explicit unsynchronized notice because its supplied availability contract has no price field. Earlier pending statements are historical; see CHANNEL_PRICING_RUNBOOK.md for setup, actual contracts, missing-rate behavior and rollback compatibility. Partner production remains gated.

## Manual District bookings — 14 October 2026

District collects payment; staff enters app/email notifications manually. Migration 020, staff entry/register, shared atomic allocation, source-scoped duplicate protection, owner/manager cancellation reasons and versioned reconciliation are implemented. Reports separate manually reported District collections/cancellation value from walk-ins and API-provider collections. No remote synchronization, refund issuance or notification ingestion. Read DISTRICT_MANUAL_HARNESS.md, DISTRICT_MANUAL_PLAN.md and DISTRICT_MANUAL_RUNBOOK.md. Local persistent migration/setup and actual verification status are recorded in the runbook.

## Operating hours administration — 23 October 2026

Owner/assigned manager Courts & hours UI and scoped staff APIs implement per-resource schedules with sport-group bulk selection, native duration and active status. Migration 021 adds before/after audit. Versioned atomic activation preserves historical and unaffected allocations, rejects changed grids with today/future allocation history, requires partner-coordination acknowledgement and invalidates old quotes. No future-dated committed-grid migration or automatic partner notification. Read OPERATING_HOURS_HARNESS.md and OPERATING_HOURS_RUNBOOK.md for actual contracts/safeguards.

## Goods stock — 24 October 2026

User narrowed scope to generic goods purchases/sales; rentals/deposits are deferred. Migration 022 and Stock & goods UI/API implement property/environment-scoped catalog, purchase receipts/costs/supplier invoices, staff sales, reasoned adjustments, durable references, nonnegative balances, owner history and CSV preview/atomic import/export. Receptionists sell/read current stock; owners/managers administer/purchase/import/export. Existing owner reports separate goods sales and purchase acquisition values; no COGS/profit or payment verification. Read GOODS_STOCK_HARNESS.md, GOODS_STOCK_PLAN.md and GOODS_STOCK_RUNBOOK.md for actual contracts, rollout and limitations.



Time presentation: calendar row labels, booking cards/details, District register, operating hours and rental booking choices display 12-hour AM/PM. Time-entry controls explicitly select hour/minute/AM-PM independent of OS locale, converting to canonical HH:mm before requests. Noon is 12:00 PM, midnight 12:00 AM (closing midnight remains end of the business day). API contracts, database times, sorting/grid calculations and ordinal dates remain unchanged.

AM/PM verification: backend/UI builds and strict typechecks passed; all 14 browser checks passed, including 6:00 AM/12:00 PM calendar headings, District PM entry persisted as canonical 13:00, operating-hours edits and existing workflows. Local UI is available on port 3000; refresh to load the new assets. No migration or API contract change required.

Local status demo for 25 October 2026, 4-5 PM: C1 booked (existing walk-in), C2 maintenance-blocked, C3 held (explicit local one-hour hold via shared allocation engine; no integration-wide TTL change), C4 available. Existing KheloMore/Playo/District confirmations preserved. Slot colours now match legend categories: green available, blue booked, amber held, red blocked. UI build/typecheck and live browser status/colour checks passed. Screenshot: ignored .local/ui-tests/status-demo-25-oct.png. Hold expires automatically; owner can release the demo maintenance block from its calendar card.

Partner booking logos: supplied Playo and KheloMore PNGs are bundled via public/partner-logos and displayed top right on confirmed partner calendar cards, with reserved text padding. UI build/typecheck passed; live browser verified both images load and remain inside their cards, with no logos on available/held/blocked cells. Screenshot saved under ignored .local/ui-tests/partner-booking-logos.png. Refresh the UI; no migration or backend change.

Booking-card layout verification: source labels and time ranges each remain single-line, timings below labels, and logo above text without overlap. Increased court column minimum width with contained calendar scrolling; dashboard bottom panels shrink correctly instead of widening mobile pages. UI build/typecheck passed; live browser checked all four booking sources at 1500px and 390px with no wrapping, logo overlap or page overflow.

Dashboard source-card verification: backend/UI builds and typechecks passed; all 16 browser checks passed. New receptionist regression verifies unique confirmed-source counts across multiple native cells, exclusion of holds, next-date reset, absent visible dashboard title/welcome and mobile containment. No database migration or backend contract change required; refresh the existing UI.

Reports simplification verification: UI build/typecheck passed; 18/18 real-browser workflows passed, including four-view navigation, hidden unrelated report sections, expandable daily rows, staff activity filtering, goods exports and mobile width checks. Financial calculations, authorization and underlying records are unchanged by this layout refinement.

Channel-overlay verification: API/UI build passed, channel availability PostgreSQL suite10/10 and browser21/21 passed. Covered scoped read access, unchanged physical availability, date reopening, manual District acknowledgement/reopening, calendar badges, popup reasons, toggle/date refresh and mobile overflow. Local API restarted on3000; live current-property overlay returned200 with saved Playo/District restrictions. No user policies were edited by this UI change.

Recent-bookings verification (30 October 2026): API/UI build passed, recent-booking PostgreSQL suite3/3 and browser suite22/22 passed. Ordering is first confirmation (not retry), holds/maintenance excluded, current cancellations retained, property/environment/mixed-group scope enforced, no customer contacts or amounts, and browser verified bounded cross-date list/refresh/calendar navigation/mobile width. No migration or user-booking changes required.

Sidebar uses locally bundled Font Awesome Free solid SVG icons, preserving text labels, role-based navigation, active colours and keyboard accessibility. Icons are decorative (aria-hidden) with fixed-width alignment; no CDN/font request is required. Distributed attribution/license is served at /licenses/font-awesome-free.txt.

Dashboard quick actions now include receptionist shortcuts for memberships, Collections, goods sales and District entry, with Font Awesome icons. Owners/managers retain administration shortcuts and Reports when enabled. Tiles navigate to existing scoped modules; membership/District creation shortcuts respect module flags. Side cards size to their content rather than stretching to match the calendar height.

Slot popup compact layout: maximum width620px, tighter heading/quote/form/payment spacing and readable42px fields. Mobile remains single-column with internal dialog scrolling. Inline errors, focus containment, original retry identity and dismissal locks remain intact.

District register compact layout: reference/status/source and court/date/time use concise separated rows instead of nested panels. Owner/manager reconciliation and cancellation forms expand under Review / cancellation; status stays visible when collapsed. Review is still manual, and no booking or financial state is changed by expanding a row.

Simple-English copy pass: simplified instructions across calendar bookings, channel availability, Collections/cash closing, memberships, pricing, District entry, hours, goods/imports, rentals and reports. Only displayed instructions changed; transaction rules and saved data remain unchanged.

Branding: supplied root play360logo.jpeg is copied unchanged to public/brand/play360-logo.jpeg and shown on the sidebar and sign-in screen. Full artwork and proportions are preserved with descriptive alt text and smaller mobile sizes. Partner booking logos are separate assets.

Header Log out button appears beside the role on every signed-in screen. It uses the existing server logout endpoint and clears the UI through the session-expired handler. Disabled while busy or retaining a pending Collections receipt. Account session controls remain available.

Header profile dropdown replaces the separate logout button. Click or desktop hover opens Account and Log out; outside click, Escape and leaving focus close it. Touch and keyboard work. Current staff records/session do not provide personal display names, so the trigger shows the signed-in role rather than an invented name. Existing pending-payment/busy locks still apply.

Compact login: reduced logo and panel size, shorter simple-English text, password visibility toggle with accessible label/pressed state, preserved autocomplete, and inline form errors beside Sign in. Mobile shows a small logo above the form. Authentication and password handling are unchanged; passwords are hidden by default.

Collections readability: one-page layout retained with14px shared staff table text, larger rows and section gaps, short references with full details on demand, and daily cash closing collapsed until opened. Receipt IDs/linked IDs remain available in details and CSV. Shared toolbar/court-selection wrapping and tablet form stacking fix Channel availability overflow. UI build,52 main-screen responsive checks and focused Collections expansion checks passed; no business transactions changed.

My transactions sidebar: staff can filter their own goods sales and rental issues by recorded date (IST), including completed returns. Shows item, quantity, snapshotted charge, net recorded payment, amount due and return counts. Unknown legacy payment state is explicit. Property-wide outstanding returns stay in Stock & goods; owner financial reports are unchanged. API GET /staff/properties/:propertyId/goods/my-transactions?from=YYYY-MM-DD&to=YYYY-MM-DD always uses the signed-in actor and rejects staff-ID query overrides. Restart the API after building for the new route; no migration. Goods PostgreSQL suite10/10 and mocked-data browser filtering/reference/four-width checks passed.

Bookings sidebar page: search the assigned property by inclusive service-date range (up to366 days), court, source, current status and literal reference/booking ID.50 operations per page; details show all slots of the matching whole-property booking, reference, ID, creation time and current reservation expiry. Includes cancellations/expired reservations; excludes maintenance. No contacts, payments or management actions exposed. Source names use Walk-in/Playo/KheloMore/District. Refresh after concurrent changes; page positions may shift. API GET /staff/bookings requires the new backend build/restart; no migration.

Bookings date validation: From and To are required; other filters are optional. Screen explains the366-day inclusive search limit. Reversed/overlong ranges are rejected before API submission with focused inline errors, preserving filters. Server422 errors on this search use date/court guidance rather than generic payment/minimum-price wording. UI build and browser invalid-range/reversed-date/valid-search checks passed; backend limits unchanged.

Partner identity refinement: booking register exposes separate partnerOrderReference (Playo), partnerBookingId (mapped Playo ID, KheloMore km_booking_ref, or manually entered District reference), play360BookingId (Playo externalBookingId when present, otherwise canonical ID for other sources) and optional Play360 reservation ID. Internal Play360 record ID remains separate. Search covers the original reference, mapped Playo booking ID, external reservation/booking IDs and internal ID. Missing Playo IDs are explicit, never fabricated. Playo identity joins are scoped by organization, integration, property, operation and original order. District labels remain manual/unverified. No migrations or partner wire changes. Builds, PostgreSQL5/5 and mocked-response four-width browser label/search/detail checks passed. Restart the API for updated response/search fields.

Developer monitor sidebar is shown only after the signed-in account passes /staff/developer/access. The server separately enforces the allowlist on metric reads. Local demo owner enabled at user request; preview3100. Live cards refresh every10 seconds when visible; current OS data is Windows until deployed to Ubuntu. Session end clears developer visibility and resets the next login to Dashboard. See DEVELOPER_MONITOR_RUNBOOK.md.
