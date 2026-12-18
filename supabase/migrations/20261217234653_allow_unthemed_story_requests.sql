-- Keep existing themes and allow requests with no theme.
alter table public.theme_memory_requests
  drop constraint theme_memory_requests_theme_check,
  add constraint theme_memory_requests_theme_check check (theme_code in (
    'ty_theme_childhood', 'ty_theme_youth', 'ty_theme_likes', 'ty_theme_living',
    'ty_theme_work', 'ty_theme_connections', 'ty_theme_family',
    'ty_theme_turning_points', 'ty_theme_now_future',
    'ty_20261214_childhood', 'ty_20261214_youth', 'ty_20261214_work',
    'ty_20261214_turning_points', 'ty_20261214_family', 'ty_20261214_now_future',
    'ty_20261214_likes_appendix', 'unthemed'
  ));
