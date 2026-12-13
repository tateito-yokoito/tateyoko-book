-- Allow voice workflow telemetry in the subject's own family BOOK. The
-- existing permissive policy continues to require the actor and BOOK owner.
alter policy family_guard on public.activity_logs
  with check (
    not public.family_managed(book_project_id)
    or (
      public.family_subject(book_project_id)
      and actor_user_id = auth.uid()
      and coalesce(subject_user_id, actor_user_id) = auth.uid()
      and source = 'app'
      and (
        (outcome = 'failure' and action in (
          'voice_recording_failed','voice_upload_failed','voice_transcription_failed','answer_save_failed'
        ))
        or (outcome = 'success' and action in (
          'voice_recording_succeeded','voice_upload_succeeded',
          'voice_transcription_succeeded','book_voice_save_succeeded'
        ))
      )
    )
  );
