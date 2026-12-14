-- Story requests and Mac handoff inspect only the assigned question-set code.
grant select (id, code) on public.question_sets to service_role;
