# Booking items from the calendar

## Purpose

Reception staff can sell goods or issue equipment from the booked-slot dialog. After confirming a walk-in, the same dialog shows the booking confirmation and the next actions.

For a new walk-in, **Items and rentals** starts collapsed in the customer form. Expand it to add sale and rental lines, then click **Confirm walk-in** once for the court and all selected extras. Each item can use its own payment method or be recorded for later collection. The court payment selector applies to the court charge.

## User flow

1. Confirm a walk-in or open any confirmed slot in the Dashboard calendar.
2. Choose **Sell items** or **Rent equipment**, then select an item and quantity.
3. Record Cash, UPI, Cash + UPI or choose **Record later**. Use Collections for partial payments.
4. Save. The existing goods sale or rental API creates the receipt, stock change and audit record atomically.
5. Choose **Done** after entering any accessories for a new walk-in.

Purchases, imports, rate setup and stock corrections remain on **Stock & goods**. They do not belong in a fast booking workflow.

## Display and validation rules

- Show every active item in the property inventory. The UI does not make sport-based recommendations or hide unrelated items.
- Any active item may be sold from any booked court. A sale is recorded for the current business date because it happens now; it is not treated as a court-charge amendment.
- Rental configuration and issue validation remain strict on the server. An item needs an enabled hourly rental rate, and the confirmed booking must be eligible under the existing badminton/table-tennis policy. Ineligible items remain visible with a clear explanation instead of disappearing.
- Rental charge retains the existing rule: booked minutes for the selected resource/date × snapshotted hourly rate × quantity. The server recomputes it; browser display is advisory.
- The modal uses the existing idempotency reference and retains the original command for retry after an uncertain response. A 4xx error clears the retry state so staff can correct the form.
- Pre-confirmation accessories commit together with the new court booking, stock changes and selected payments. An unavailable item, changed rate or failed collection rolls back the entire confirmation. A retry returns the original booking without repeating any stock or payment entry.
- Accessory actions on an already confirmed booking use its booking ID. A separately recorded accessory failure does not affect the completed court booking.
- Sales permanently reduce available goods. Rental issue moves stock to rented-out; returns are still recorded in Stock & goods. Cancellation does not silently return equipment or refund charges.
- Partner court bookings are never charged again for their marketplace court fee. Local goods/rental payments are separate optional property transactions.

## Out of scope

- A structured goods-sale foreign key to a booking, shared receipt across charge types, deposits, overtime fees, discounts, supplier purchases in the dialog, and automatic return/refund are not added by this slice.
