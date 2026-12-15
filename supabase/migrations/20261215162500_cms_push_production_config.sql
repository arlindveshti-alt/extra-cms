begin;

-- Save the linked follow-up and its reminder in one transaction, using the existing caller permissions.
create function public.cms_create_quick_followup_with_reminder(
  p_contact_id bigint,p_name text,p_phone text,p_due date,p_note text,p_reminder time
) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result jsonb; saved public.followups%rowtype;
begin
  if p_due is null or p_reminder is null or ((p_due+p_reminder) at time zone 'Europe/Tirane')<=now() then
    raise exception 'reminder_must_be_in_future';
  end if;
  result:=public.cms_create_quick_followup(p_contact_id,p_name,p_phone,p_due,p_note);
  update public.followups set push_remind_local=p_reminder
   where id=(result->'followup'->>'id')::bigint returning * into strict saved;
  return jsonb_set(result,'{followup}',to_jsonb(saved));
end $$;
revoke all on function public.cms_create_quick_followup_with_reminder(bigint,text,text,date,text,time) from public,anon;
grant execute on function public.cms_create_quick_followup_with_reminder(bigint,text,text,date,text,time) to authenticated;

-- The production runner and VAPID keys stay inside this Supabase project.
do $$ begin
 if not exists(select 1 from vault.secrets where name='cms_push_runner_v1') then
  perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'cms_push_runner_v1','Extra CMS cron request authentication');
 end if;
end $$;
create function public.cms_push_service_keys(p_public text default null,p_private text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare k jsonb; runner text;
begin
  if p_public is not null or p_private is not null then
    if not coalesce(p_public ~ '^[A-Za-z0-9_-]{87}$' and p_private ~ '^[A-Za-z0-9_-]{43}$',false) then raise exception 'invalid VAPID key format'; end if;
    perform pg_catalog.pg_advisory_xact_lock(79002011);
    if not exists(select 1 from vault.secrets where name='cms_push_vapid_v1') then
      perform vault.create_secret(jsonb_build_object('publicKey',p_public,'privateKey',p_private)::text,
                                  'cms_push_vapid_v1','Extra CMS Web Push VAPID keys');
    end if;
  end if;
  select v.decrypted_secret::jsonb into k from vault.decrypted_secrets v where v.name='cms_push_vapid_v1';
  select v.decrypted_secret into runner from vault.decrypted_secrets v where v.name='cms_push_runner_v1';
  return coalesce(k,'{}'::jsonb)||jsonb_build_object('runner',runner);
end $$;
revoke all on function public.cms_push_service_keys(text,text) from public,anon,authenticated;
grant execute on function public.cms_push_service_keys(text,text) to service_role;

commit;
