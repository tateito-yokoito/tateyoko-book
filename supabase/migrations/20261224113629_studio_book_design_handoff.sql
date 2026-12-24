begin;

create or replace function public.studio_release(pid uuid,rev int,recipient uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 b public.book_projects; d book_studio.drafts; s jsonb; m jsonb; n integer:=0;
 extras jsonb; g uuid; member text; slot int:=0;
 aid uuid; qid text; uq uuid; info jsonb; total int:=0; count_audio int:=0;
 cover public.book_cover_settings;
 paper jsonb; old_story_id text; choice jsonb; photo_ids jsonb; released_answers jsonb:='{}';
begin
 if auth.uid()=recipient or not exists(select from public.admin_users where user_id=auth.uid() and role='owner' and is_active) or public.experience_data_allowed(pid,false) is not true then raise insufficient_privilege;end if;
 select * into b from public.book_projects where id=pid and owner_user_id=recipient and status='active'
    and production_method_v2='interview_staff' and access_status='paid' for update;
 if not found or not exists(select from public.admin_users where user_id=auth.uid() and role='owner' and is_active) or public.experience_data_allowed(pid,false) is not true then raise insufficient_privilege;end if;
 select * into d from book_studio.drafts where project=pid and account=recipient and subject=b.subject_person_id
    and stage='ready' and revision=rev for update;
 if not found then raise exception '引き渡し済み、または準備完了の版が変わりました';end if;
 perform 1 from public.persons where id=d.subject and family_id=b.family_id and updated_at is not distinct from (d.baseline->>'updated')::timestamptz for update;
 if not found or exists(select from public.answers where book_project_id=pid)
    or book_studio.questions(pid) is distinct from d.initial_questions or exists(select from public.answer_text_drafts where book_project_id=pid) or exists(select from public.answer_recording_attempts where book_project_id=pid)
    or exists(select from public.book_cover_settings where book_project_id=pid)
    or exists(select from public.book_work_manifests where book_project_id=pid)
    or exists(select from public.media_assets where book_project_id=pid)
 then raise exception '既存データかプロフィールの変更があります';end if;
 if d.doc->'ids' is not null and (
   jsonb_typeof(d.doc->'ids') <> 'array' or jsonb_array_length(d.doc->'ids')=0 or exists (
     select from jsonb_array_elements_text(d.doc->'ids') chosen(id)
     where not exists(select from jsonb_array_elements(d.doc->'stories') story where story->>'id'=chosen.id)
   ) or jsonb_array_length(d.doc->'ids') <> (select count(distinct id) from jsonb_array_elements_text(d.doc->'ids') chosen(id))
 ) then raise exception '収録範囲の個別設定を確認してください';end if;
 if not exists(select from public.experience_contracts c join public.commerce_orders o on o.id=c.order_id
 where c.book_project_id=pid and c.subject_person_id=d.subject and o.status='paid' and o.book_project_id=pid and c.refund_confirmed_at is null
 and c.payment_confirmed_at is not null and not exists(select from public.experience_refund_requests r where r.order_id=c.order_id))
 then raise exception '契約または返金状況を確認してください';end if;
 cover:=jsonb_populate_record(null::public.book_cover_settings,d.doc->'coverSettings');
 if cover.premium_cover_photo_path is not null and not exists (
   select from storage.objects
   where bucket_id='photos' and name=cover.premium_cover_photo_path
     and name like 'interview-work/'||pid::text||'/%' and name like '%.jpg'
     and (metadata->>'size')::bigint>0
 ) then raise exception 'プレミアム冊子の表紙写真がありません';end if;
 paper:='{"version":"photo-first-v1","choices":{}}'::jsonb;
 update book_studio.drafts set stage='released',revision=revision+1 where project=pid;
 if exists(select from public.user_questions where book_project_id=pid and (sequence_order not between 1 and 9999 or question_id like 'INTERVIEW_SLOT_%')) then raise exception '既存の質問を確認してください';end if;
 update public.user_questions set sequence_order=sequence_order+10000 where book_project_id=pid;
 for s in select value from jsonb_array_elements(d.doc->'stories') loop
   n:=n+1; qid:='INTERVIEW_SLOT_'||n;
   if s ? 'private' or s ? 'locked' or coalesce(s->>'include','true')<>'true' then raise exception '本人限定の語りを除外してください';end if;
   insert into public.questions(id,sequence_order,content,is_active)
    values(qid,900000+n,'インタビュー '||n,false) on conflict(id) do nothing;
   info:=jsonb_build_object('interview',true,'theme_code',s->>'themeCode','theme_label',s->>'themeLabel',
    'theme_order',s->'themeOrder','include_in_book_body',true,'book_wording_adjusted',true);
   insert into public.user_questions(user_id,book_project_id,question_id,sequence_order,is_active,custom_question_text,question_text_snapshot,chapter,chapter_title_snapshot,status,source_type,answered_at,meta_json)
    values(recipient,pid,qid,n,true,s->>'question',s->>'question',s->>'themeLabel',s->>'themeLabel','answered','master',now(),info) returning id into uq;
   insert into public.answers(user_id,book_project_id,user_question_id,question_id,sequence_order,transcript_edited,transcript_readable,speaker_person_id,subject_person_id,meta_json)
    values(recipient,pid,uq,qid,n,s->>'body',s->>'body',d.subject,d.subject,info) returning id into aid;
   count_audio:=count_audio+jsonb_array_length(s->'audio');
   for m in select value from jsonb_array_elements((s->'audio')||coalesce(s->'photos','[]')) loop
     if not exists(select from storage.objects o where o.bucket_id=(case when o.name like '%.m4a' then 'audio' else 'photos' end) and o.name like 'interview-work/%' and o.name=m->>'path'
       and split_part(o.name,'/',2)=pid::text and (o.metadata->>'size')::bigint>0) then raise exception '素材が不足しています';end if;
   end loop;
   insert into public.media_assets(answer_id,user_id,asset_type,storage_path,is_primary,book_project_id,family_id,person_id,meta_json,created_at)
    select aid,recipient,case when j<=jsonb_array_length(s->'audio') then 'audio' else 'photo' end,v->>'path',j=1,pid,b.family_id,d.subject,
    jsonb_build_object('book_layout',v->'layout','width',v->'width','height',v->'height','duration_seconds',v->'seconds'),now()+j*interval '1 millisecond'
    from jsonb_array_elements((s->'audio')||coalesce(s->'photos','[]')) with ordinality t(v,j);
   -- Draft photo IDs are storage paths and draft story IDs are import IDs.
   -- Match them to the released rows so the existing layout still applies.
   old_story_id:=s->>'id';
   if old_story_id is not null then
     released_answers:=released_answers||jsonb_build_object(old_story_id,aid);
   end if;
   choice:=coalesce(cover.paper_layout->'choices',d.doc->'choices')->old_story_id;
   if jsonb_typeof(choice->'photoIds')='array' then
     select jsonb_agg(a.id order by source.position) into photo_ids
     from jsonb_array_elements_text(choice->'photoIds') with ordinality source(path,position)
     join public.media_assets a on a.answer_id=aid and a.asset_type='photo' and a.storage_path=source.path;
     if jsonb_array_length(photo_ids)=jsonb_array_length(choice->'photoIds') then
       paper:=jsonb_set(paper,array['choices',aid::text],jsonb_build_object('variant',choice->>'variant','photoIds',photo_ids));
     end if;
   end if;
 end loop;
 if n=0 or count_audio<n then raise exception '肉声と本文を確認してください';end if;
 if d.doc->'ids' is not null then
   insert into public.book_work_manifests(book_project_id,answer_ids)
   select pid,array_agg((released_answers->>chosen.id)::uuid order by chosen.position)
   from jsonb_array_elements_text(d.doc->'ids') with ordinality chosen(id,position);
 end if;
 insert into public.book_cover_settings(
   book_project_id,title,subtitle,footer_text,cover_style,cloth_color,print_color,paper_layout,
   include_web_book_qr,cover_photo_path,cover_photo_transform,standard_extra_copy_count,
   premium_copy_count,premium_hardcover_selected,include_gift_package,premium_title,premium_subtitle,
   premium_footer_text,premium_cover_style,premium_cloth_color,premium_print_color,
   premium_cover_photo_mode,premium_cover_photo_path,premium_cover_photo_transform
 ) values(
   pid,d.doc->>'title',coalesce(d.doc->>'subtitle',''),coalesce(d.doc->>'footerText',''),coalesce(cover.cover_style,'print'),
   coalesce(cover.cloth_color,'#1f3a36'),coalesce(nullif(cover.print_color,''),nullif(d.doc->>'color',''),'#a9bcb6'),paper,
   coalesce(cover.include_web_book_qr,false),d.doc->>'coverPath',coalesce(nullif(d.doc->'transform','null'::jsonb),'{}'),
   coalesce(cover.standard_extra_copy_count,b.ordered_standard_extra_copy_count,0),
   coalesce(cover.premium_copy_count,b.ordered_premium_copy_count,0),coalesce(cover.premium_hardcover_selected,false),
   coalesce(cover.include_gift_package,false),cover.premium_title,cover.premium_subtitle,
   cover.premium_footer_text,cover.premium_cover_style,cover.premium_cloth_color,cover.premium_print_color,
   coalesce(cover.premium_cover_photo_mode,'inherit'),cover.premium_cover_photo_path,cover.premium_cover_photo_transform
 );
 update public.book_projects set onboarding_status='completed',onboarding_completed_at=now(),current_onboarding_user_question_id=null,title=d.doc->>'title' where id=pid;
 if d.family_setup ? 'people' then
   perform 1 from public.persons where family_id=b.family_id order by id for update;
   if (select jsonb_agg(jsonb_build_object('id',id,'display_name',display_name,'birth_year',birth_year,'gender',gender,'is_deceased',is_deceased,'updated',updated_at) order by id) from public.persons where family_id=b.family_id) is distinct from d.family_setup->'base' then
     raise exception '家族情報が更新されています。再確認してください';
   end if;
   perform book_studio.write_family(b.family_id,d.subject,d.family_setup->'people');
   extras:=d.family_setup->'setup';
   if extras is not null then
     perform book_studio.check_setup(pid,d.family_setup->'people',extras);
     if not exists(select from public.families where id=b.family_id and owner_user_id=recipient) then raise insufficient_privilege;end if;
     for member in select jsonb_object_keys(extras->'portraits') loop
       update public.persons set portrait_storage_path=extras->'portraits'->>member,updated_at=now() where id=member::uuid and family_id=b.family_id and portrait_storage_path is null;
       if not found then raise exception 'すでに顔写真があります';end if;
     end loop;
     for m in select jsonb_array_elements(extras->'groups') loop
       if exists(select from family_private.sharing_groups where family_id=b.family_id and name=btrim(m->>'name')) then raise exception '同じ名前のグループがあります';end if;
       insert into family_private.sharing_groups(family_id,name,created_by) values(b.family_id,btrim(m->>'name'),recipient) returning id into g;
       insert into family_private.sharing_group_members(group_id,user_id,is_admin) values(g,recipient,true);
       insert into family_private.sharing_group_display_people(group_id,person_id) select distinct g,value::uuid from jsonb_array_elements_text(m->'ids');
     end loop;
     for m in select jsonb_array_elements(extras->'rings') loop
       select i into slot from generate_series(1,3) i where not exists(select from public.family_free_stories where person_id=d.subject and question_slot=i) order by i limit 1;
       if slot is null then raise exception '年輪の空きがありません。既存の語りを確認してください';end if;
       insert into public.family_free_stories(family_id,person_id,question_slot,question_key,question_text,body,visibility,created_by)
         values(b.family_id,d.subject,slot,'interview_'||pid||'_'||slot,m->>'title',m->>'body','private',recipient) returning id into g;
       if not exists(select from public.family_free_stories where id=g and visibility='private') then raise exception '本人限定にできません';end if;
     end loop;
   end if;
   update book_studio.drafts set family_setup='{}' where project=pid;
 end if;
 if d.locked is not null then
   if not exists(select from public.user_person_links where user_id=recipient and person_id=d.subject and role='self')
     or not exists(select from public.families where id=b.family_id and owner_user_id=recipient)
     or not exists(select from storage.objects where bucket_id='audio' and name=d.locked->>'path'
       and name like recipient::text||'/'||(d.locked->>'id')||'/studio-%.mp4' and (metadata->>'size')::int>0)
     then raise exception '本人限定の音声または対象者を確認してください';end if;
   select i into slot from generate_series(1,3) i where not exists(select from public.family_free_stories where person_id=d.subject and question_slot=i) order by i limit 1;
   if slot is null then raise exception '本人限定の年輪の空きがありません';end if;
   g:=(d.locked->>'id')::uuid;
   insert into public.family_free_stories(id,family_id,person_id,question_slot,question_key,question_text,body,visibility,created_by)
     values(g,b.family_id,d.subject,slot,'interview_'||pid||'_private',d.locked->>'title',d.locked->>'body','private',recipient);
   insert into public.family_free_story_media(story_id,storage_bucket,storage_path,asset_type,uploaded_by,duration_seconds)
     values(g,'audio',d.locked->>'path','audio',recipient,(d.locked->>'seconds')::int);
   if not exists(select from public.family_free_stories where id=g and visibility='private') then raise exception '本人限定の設定を確認してください'; end if;
 end if;
 if nullif(btrim(d.doc->>'displayName'),'') is not null then
   update public.persons set display_name=btrim(d.doc->>'displayName') where id=d.subject;
 end if;
 insert into book_studio.events values(pid,auth.uid(),'release',rev+1,now(),null);
 return jsonb_build_object('stage','released','stories',n,'audio',count_audio);
end $$;

create or replace function book_studio.media_access(bucket text, path text, writing boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
   select from book_studio.drafts d join public.book_projects b on b.id=d.project and b.owner_user_id=d.account and b.subject_person_id=d.subject
   where d.project::text=split_part(path,'/',2) and b.status='active' and b.access_status='paid' and b.production_method_v2='interview_staff'
    and path ~ '^interview-work/[a-f0-9-]{36}/[a-f0-9-]{36}[.](m4a|jpg)$'
    and bucket=case when path like '%.m4a' then 'audio' else 'photos' end
    and ((d.stage in ('editing','ready') and (not writing or d.stage='editing') and auth.uid()<>d.account
      and exists(select from public.admin_users where user_id=auth.uid() and is_active and role in ('owner','operator')))
    or (d.stage='released' and not writing and d.account=auth.uid() and (
      exists(select from public.media_assets where book_project_id=d.project and storage_path=path)
      or (bucket='photos' and exists(select from public.book_cover_settings c where c.book_project_id=d.project
          and path in (c.cover_photo_path,c.premium_cover_photo_path)))
    )))
 )
$$;

commit;
