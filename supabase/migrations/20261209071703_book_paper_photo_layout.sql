-- NULL identifies editions frozen with the previous page layout.
-- The existing cover-settings RLS and completion lock also protect this field.
alter table public.book_cover_settings
  add column if not exists paper_layout jsonb
    check (paper_layout is null or jsonb_typeof(paper_layout) = 'object');
