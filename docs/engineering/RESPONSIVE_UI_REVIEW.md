# Responsive UI review

Reviewed 4 November 2026 against the locally running application in headless Chrome. Read-only owner navigation; no business records changed.

Checked main screens at 360, 390, 768 and 1366 CSS pixels: 52 screen/width combinations. This checks document width and visible form controls, not every possible workflow or browser.

| Screen | 360 | 390 | 768 | 1366 |
|---|---|---|---|---|
| Dashboard | Fits | Fits | Fits | Fits |
| Collections | Fits | Fits | Fits | Fits |
| Channel availability | Fits | Fits | Overflow | Fits |
| Stock & goods | Fits | Fits | Fits | Fits |
| District bookings | Fits | Fits | Fits | Fits |
| Memberships | Fits | Fits | Fits | Fits |
| Courts & hours | Fits | Fits | Fits | Fits |
| Pricing & plans | Fits | Fits | Fits | Fits |
| Staff | Fits | Fits | Fits | Fits |
| Operations | Fits | Fits | Fits | Fits |
| Reports | Fits | Fits | Fits | Fits |
| Approvals | Fits | Fits | Fits | Fits |
| Account | Fits | Fits | Fits | Fits |

Finding: Channel availability at768px expands the document to902px. Court checkboxes TT01?TT04 extend beyond the viewport. Its court-selection layout needs wrapping/containment at tablet widths.

No uncaught browser JavaScript errors or visible alert messages were observed. Calendar and data tables may scroll within their own containers; this is expected.

Limits: current local data and owner role only. Report subviews, expanded forms, populated long records, every dialog, device keyboard/zoom, other roles and Safari/Firefox were not exhaustively checked. Prior focused login/booking/District checks cover selected mobile interactions but do not certify all modules.

Evidence: ignored .local/responsive-audit.json and .local/ui-tests/responsive-768-Channel-availability.png. No code fixes made during this review.

## Follow-up after readability changes

Repeated all13 owner screens at360/390/768/1366px:52 checks passed with no document overflow, offscreen form controls or uncaught browser errors. Channel availability tablet overflow is resolved by wrapping button/court groups and stacking form grids below900px. Earlier table/finding above records the original review, not the current result.

Shared staff tables now use14px body text and larger row padding, with contained horizontal scrolling. Collections keeps one page, expands full identifiers on demand and collapses daily closing by default. Focused browser check verified the closing form expansion, reference disclosure where available, font size and mobile containment; no financial writes were performed. Other expanded forms, all data states and other browsers remain outside exhaustive coverage.
