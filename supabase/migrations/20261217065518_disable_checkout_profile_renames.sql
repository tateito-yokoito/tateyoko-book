-- Checkout only reads the purchaser and the selected person. Block calls
-- from cached versions of the purchase screen as well.
revoke execute on function public.confirm_own_book_subject_name(uuid,text,text),
  public.confirm_book_subject_name_readings(uuid,text,text,text,text)
  from public, anon, authenticated;
