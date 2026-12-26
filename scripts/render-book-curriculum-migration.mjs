import { readFileSync } from 'node:fs';

const catalog = JSON.parse(readFileSync(new URL('../supabase/functions/_shared/book-curriculum-20261214.json', import.meta.url)));
if (process.argv.includes('--initial-seed')) {
  catalog.themes = catalog.themes.map(theme => theme.initialPurpose
    ? {...theme, label: theme.previousLabels[0], purpose: theme.initialPurpose}
    : theme);
}

const quote = value => "'" + String(value).replaceAll("'", "''") + "'";
const chapterId = theme => 'ty_20261214_' + theme;
const values = rows => rows.map(row => '  (' + row.join(', ') + ')').join(',\n');
const themeById = new Map(catalog.themes.map(theme => [theme.id, theme]));
const chapterRows = catalog.themes.map(theme => [
  quote(chapterId(theme.id)), quote(theme.label), quote(theme.purpose), theme.order, 'true',
]);
const questionRows = catalog.questions.map((question, index) => {
  const theme = themeById.get(question.themeId);
  const appendix = question.phase === 'after-main';
  const opening = question.phase === 'opening';
  const label = appendix ? theme.appendixLabel : theme.label;
  const metadata = {
    curriculum_version: catalog.version,
    short_title: question.title,
    question_role: question.kind === 'extra' ? 'theme_extra' : opening ? 'starting_conversation' : 'theme_main',
    flow_type: opening ? 'onboarding' : 'story',
    ...(opening ? { flow_phase: 'onboarding', onboarding_group: 'starting_conversation', onboarding_order: question.order } : {}),
    theme_code: chapterId(appendix ? 'likes_appendix' : theme.id),
    theme_order: appendix ? 7 : theme.order,
    theme_label: label,
    presentation_phase: question.phase,
    theme_question_order: question.order,
    include_in_story_list: !opening,
    include_in_book_body: true,
    prompt_hint: question.hint.join('\n'),
  };
  return [
    quote(question.id), quote(label), quote(question.question), quote(metadata.theme_code),
    quote(JSON.stringify(metadata)) + '::jsonb', index + 1,
  ];
});
const appendixLabel = catalog.themes[0].appendixLabel;
chapterRows.push([quote(chapterId('likes_appendix')), quote(appendixLabel), 'null', '7', 'true']);
const code = quote(catalog.version);
process.stdout.write(`-- Generated from supabase/functions/_shared/book-curriculum-20261214.json.
-- The catalogue is additive. Existing assignments and defaults are preserved.

insert into public.chapters (id, label, description, display_order, is_active)
values
${values(chapterRows)}
on conflict (id) do nothing;

insert into public.question_sets (code, name, product_type, version, is_active, is_default, meta_json)
values (${code}, 'BOOK 6テーマ・2026年12月14日版', 'koebook', ${code}, true, false,
  '{"basic_question_count":21,"extra_question_count":27,"main_theme_count":6}'::jsonb)
on conflict (code) do nothing;

lock table public.questions in share row exclusive mode;

with rows(id, chapter, content, chapter_id, meta_json, catalog_order) as (
values
${values(questionRows)}
), existing as (
  select coalesce(max(sequence_order), 0) as last_order from public.questions
)
insert into public.questions (id, sequence_order, chapter, content, chapter_id, is_active, meta_json)
select rows.id, existing.last_order + rows.catalog_order, rows.chapter, rows.content, rows.chapter_id, true, rows.meta_json
from rows cross join existing
on conflict (id) do nothing;

insert into public.question_set_items
  (question_set_id, question_id, sequence_order, chapter_id, chapter_title_snapshot,
   chapter_subtitle_snapshot, question_text_snapshot, prompt_hint_snapshot, is_required, is_active, meta_json)
select s.id, q.id, row_number() over (order by q.sequence_order), c.id, c.label,
  c.description, q.content, q.meta_json->>'prompt_hint', true, true, q.meta_json
from public.question_sets s
join public.questions q on q.meta_json->>'curriculum_version'=s.code
join public.chapters c on c.id=q.chapter_id
where s.code=${code} and q.meta_json->>'question_role'<>'theme_extra'
  and not exists (select 1 from public.question_set_items existing
    where existing.question_set_id=s.id and existing.question_id=q.id);
`);
