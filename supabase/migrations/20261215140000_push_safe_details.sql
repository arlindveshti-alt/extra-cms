begin;

-- Only these categories may leave the authenticated screen.
alter table public.agenda_events add column notification_kind text not null default 'task'
  check(notification_kind in ('task','call','meeting','viewing'));

create function public.cms_push_notice(p_job bigint,p_picked timestamptz)
returns jsonb language sql stable security definer set search_path='' as $$
  select case q.kind
    when 'assignment' then (
      select jsonb_build_object(
        'category',a.notification_kind,
        'day',to_char(a.event_date,'DD.MM'),
        'time',left(a.start_time::text,5)
      )
      from public.agenda_events a where a.id=q.target_id and a.owner_id=q.owner_id
       and a.kind='task' and a.owner_id is distinct from a.created_by and a.completed_at is null
    )
    when 'followup' then (
      select jsonb_build_object(
        'category','followup',
        'day',to_char(f.push_remind_at at time zone 'Europe/Tirane','DD.MM'),
        'time',to_char(f.push_remind_at at time zone 'Europe/Tirane','HH24:MI')
      )
      from public.followups f where f.id=q.target_id and f.user_id=q.owner_id
        and f.completed is false and f.push_remind_at=q.send_at
    )
  end
  from public.cms_push_queue q join public.profiles p on p.id=q.owner_id and p.is_active
  where q.id=p_job and q.picked_at=p_picked and q.state='working' and q.expires_at>now();
$$;
revoke all on function public.cms_push_notice(bigint,timestamptz) from public, anon, authenticated;
grant execute on function public.cms_push_notice(bigint,timestamptz) to service_role;

commit;
