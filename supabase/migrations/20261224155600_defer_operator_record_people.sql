begin;
-- studio_release writes the new people after it updates the draft stage.
drop trigger studio_link_delivered_people on book_studio.drafts;
create constraint trigger studio_link_delivered_people after update on book_studio.drafts
deferrable initially deferred for each row
when (new.stage='released' and old.stage is distinct from new.stage)
execute function book_studio.link_delivered_people();
commit;
