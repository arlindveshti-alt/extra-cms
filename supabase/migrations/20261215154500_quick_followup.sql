-- One transaction. SECURITY INVOKER preserves all existing row-level policies.
create or replace function public.cms_create_quick_followup(
  p_contact_id bigint, p_name text, p_phone text, p_due date, p_note text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  new_name text := pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_name,'')), '\s+', ' ', 'g');
  new_phone text := nullif(pg_catalog.btrim(coalesce(p_phone,'')), '');
  digits text := pg_catalog.regexp_replace(coalesce(p_phone,''), '[^0-9]', '', 'g');
  c public.contacts%rowtype;
  f public.followups%rowtype;
  ids bigint[];
  admin_user boolean;
begin
  select p.role='admin' into admin_user from public.profiles p
    where p.id=actor and p.is_active and p.role in ('admin','agent');
  if admin_user is null then raise exception 'not_authorized' using errcode='42501'; end if;
  if p_due is null or pg_catalog.length(coalesce(p_note,''))>1000 then
    raise exception 'invalid_followup';
  end if;

  if p_contact_id is not null then
    select * into c from public.contacts where id=p_contact_id and (owner_id=actor or admin_user);
    if not found then raise exception 'contact_unavailable' using errcode='42501'; end if;
  else
    if pg_catalog.length(new_name) not between 1 and 120 or
       (new_phone is not null and (pg_catalog.length(new_phone)>40 or pg_catalog.length(digits)<6 or new_phone !~ '^[+0-9 ()-]+$')) then
      raise exception 'invalid_contact';
    end if;
    -- Serialize quick creates for the same owner. Never merge across agents.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('extra-cms-quick-followup:'||actor::text,0));
    select pg_catalog.array_agg(id) into ids from public.contacts
      where owner_id=actor and case when new_phone is not null then
        pg_catalog.regexp_replace(coalesce(phone,''),'[^0-9]','','g')=digits
      else pg_catalog.translate(pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.btrim(full_name),'\s+',' ','g')),'ëç','ec')=
           pg_catalog.translate(pg_catalog.lower(new_name),'ëç','ec') end;
    if pg_catalog.cardinality(ids)>1 then raise exception 'choose_existing_contact'; end if;
    if ids[1] is not null then
      select * into strict c from public.contacts where id=ids[1] and owner_id=actor;
    else
      insert into public.contacts(owner_id,full_name,phone,client_type,status,priority)
      values(actor,new_name,new_phone,'bleres','i_ri','normal') returning * into c;
    end if;
  end if;
  insert into public.followups(contact_id,user_id,due_date,note,status,completed)
  values(c.id,c.owner_id,p_due,nullif(pg_catalog.btrim(coalesce(p_note,'')),''),'në_pritje',false) returning * into f;
  return pg_catalog.jsonb_build_object('contact',pg_catalog.to_jsonb(c),'followup',pg_catalog.to_jsonb(f));
end $$;
revoke all on function public.cms_create_quick_followup(bigint,text,text,date,text) from public,anon;
grant execute on function public.cms_create_quick_followup(bigint,text,text,date,text) to authenticated;
