-- Manuelle Reihenfolge der Sessions in der Admin-Übersicht.
-- Die Nummer in der Liste ergibt sich aus der Position unter den nicht
-- archivierten Sessions; sort_order selbst darf Lücken haben.

alter table public.live_sessions add column if not exists sort_order integer;

-- Bestehende Sessions nach der bisherigen Anzeige (neueste zuerst) durchnummerieren.
update public.live_sessions s set sort_order = o.rn
from (select id, row_number() over (order by created_at desc, id) as rn from public.live_sessions) o
where s.id = o.id and s.sort_order is null;

alter table public.live_sessions alter column sort_order set not null;
create index if not exists live_sessions_sort_idx on public.live_sessions (sort_order);

-- Neue Sessions (auch Duplikate) und wiederhergestellte Sessions ans Ende.
create or replace function public.live_sessions_set_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.sort_order is null
     or tg_op = 'UPDATE' and old.status = 'archived' and new.status <> 'archived' then
    select coalesce(max(sort_order), 0) + 1 into new.sort_order
    from public.live_sessions where status <> 'archived' and id <> new.id;
  end if;
  return new;
end $$;

drop trigger if exists live_sessions_set_order on public.live_sessions;
create trigger live_sessions_set_order before insert or update of status on public.live_sessions
  for each row execute function public.live_sessions_set_order();

-- Reihenfolge speichern: p_ids in der gewünschten Reihenfolge (RLS prüft die Rechte).
create or replace function public.live_reorder_sessions(p_ids uuid[]) returns void
language plpgsql security invoker set search_path = public as $$
begin
  update public.live_sessions s set sort_order = o.idx
  from unnest(p_ids) with ordinality as o(id, idx)
  where s.id = o.id and s.sort_order is distinct from o.idx::integer;
end $$;

revoke execute on function public.live_reorder_sessions(uuid[]) from public, anon;
grant execute on function public.live_reorder_sessions(uuid[]) to authenticated;
revoke execute on function public.live_sessions_set_order() from public, anon;
