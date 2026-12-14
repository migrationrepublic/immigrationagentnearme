-- Migration: Hard database guarantee against double-booking (future slots)
-- Status: NOT YET APPLIED — requires approval before running on production.
--
-- Why: the app now reserves a slot BEFORE taking payment and resolves races
-- in code (BookingService.holdsSlot), but only a unique index makes it
-- impossible for two active bookings to share a date+time.
--
-- Difference from prevent_cross_type_double_booking.sql (never applied):
-- that index could not be created because PAST bookings already contain
-- double-booked slots (e.g. 2026-09-28 13:00), and existing booking data must
-- not be changed. This index only covers bookings from 2026-11-25 onward, so
-- historical rows are untouched. 'pending' online-checkout reservations count
-- as active, so they hold the slot while the customer pays.
--
-- STEP 1 — run this check first. It must return ZERO rows; if it returns any,
-- resolve those bookings with the business owner before running step 2.
--
--   SELECT date, time, COUNT(*) AS active_bookings
--   FROM bookings
--   WHERE status <> 'cancelled' AND date >= DATE '2026-11-25'
--   GROUP BY date, time
--   HAVING COUNT(*) > 1;
--
-- STEP 2:
CREATE UNIQUE INDEX IF NOT EXISTS bookings_active_slot_unique_from_2026_11_25
  ON bookings (date, time)
  WHERE status <> 'cancelled' AND date >= DATE '2026-11-25';
