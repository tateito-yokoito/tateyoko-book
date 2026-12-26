-- Rename the chapter without changing its ID, order, questions or answers.
update public.chapters
set label = '人生の苦難と転機',
    description = '苦難や人生の流れを変えた出来事を思い出し、どう向き合い、何に支えられたかを振り返る。'
where id in ('ty_20261214_turning_points', 'ty_theme_turning_points');

update public.questions q
set chapter = c.label,
    meta_json = coalesce(q.meta_json, '{}'::jsonb) || jsonb_build_object('theme_label', c.label)
from public.chapters c
where q.chapter_id = c.id
  and c.id in ('ty_20261214_turning_points', 'ty_theme_turning_points');

update public.question_set_items item
set chapter_title_snapshot = c.label,
    chapter_subtitle_snapshot = c.description,
    meta_json = coalesce(item.meta_json, '{}'::jsonb) || jsonb_build_object('theme_label', c.label)
from public.chapters c
where item.chapter_id = c.id
  and c.id in ('ty_20261214_turning_points', 'ty_theme_turning_points');
