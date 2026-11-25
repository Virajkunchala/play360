# Playo v2 adapter

Read docs/engineering/PLAYO_INTEGRATION.md for reviewed contracts, user-approved local-only settings, transaction hooks, unanswered production questions and test matrix.

Read root playo-api_integration and playo-postman-collection.json. Preserve relative paths and string requestStatus "1"/"0". Availability boolean controls court booking; ticketsAvailable 0 does not negate true.

Support selected order/direct flow via validated configuration. Order create/confirm, direct create and booking cancel apply all entries or none. Confirm returns bookingIds. Order cancel also cancels associated confirmed bookings.

Keep playoOrderId, externalOrderId, externalBookingId and playoBookingId distinct. Order create ID string; direct create integer; response/cancel string. Parse integers losslessly or validate agreed safe bounds. Return matching mapping for every entry.

Times HH:MM:SS; timezone, expiry, omitted endTime, errors/retries and duplicate semantics require agreement. Never guess production values. Preserve price/paidAtPlayo/clubDiscount separately and tolerate documented default contacts without treating them verified. Booking map is optional and does not allocate inventory.
