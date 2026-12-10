-- Synthetic timestamps only. Run on the explicitly selected TEST or production project.
with cases(name, payment, delivery, expected) as (
  values
  ('month-end-undelivered', timestamptz '2026-01-31 12:00+09', timestamptz 'infinity', timestamptz '2026-04-30 23:59:59.999999+09'),
  ('delivered-on-last-day', timestamptz '2026-01-31 12:00+09', timestamptz '2026-04-30 23:30+09', timestamptz '2026-06-14 23:59:59.999999+09'),
  ('late-delivery', timestamptz '2026-01-31 12:00+09', timestamptz '2026-05-01 00:00+09', timestamptz '2026-04-30 23:59:59.999999+09'),
  ('jst-payment-date', timestamptz '2025-11-30 15:00+00', timestamptz 'infinity', timestamptz '2026-03-01 23:59:59.999999+09')
)
select name, family_private.book_gift_base_guarantee_deadline(payment, delivery) = expected as passed from cases order by name;
