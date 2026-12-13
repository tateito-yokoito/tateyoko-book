-- The optional opening prompt has a high sequence number because it is added
-- on demand. Its catalog ID and chapter identify it as part of the opening.
do $migration$
declare
  definition text;
  current_clause constant text := $clause$else (q.sequence_order is null or q.sequence_order>4) and not (q.question_id='TY_ONB04' and q.meta_json->>'onboarding_group'='starting_motivation') end$clause$;
  revised_clause constant text := $clause$else (q.sequence_order is null or q.sequence_order>4)
         and not (q.question_id='TY_ONB04' and q.meta_json->>'onboarding_group'='starting_motivation')
         and not (q.question_id='BOOK_OPTIONAL_OPENING_FREE'
           and coalesce(q.meta_json->>'onboarding_group','')='starting_conversation'
           and q.is_active is true)
       end$clause$;
begin
  definition := pg_get_functiondef('public.guard_experience_content_write()'::regprocedure);
  if strpos(definition, revised_clause) > 0 then
    return;
  end if;
  if strpos(definition, current_clause) = 0 then
    raise exception 'Unexpected main experience condition in guard_experience_content_write';
  end if;
  execute replace(definition, current_clause, revised_clause);
end;
$migration$;
