-- Doggos PMS — Phase 1: kennels, kennel assignment, staff edits (migration 0006)
-- Continues doggos-booking-engine/supabase/migrations 0001–0005 (same database).
-- Run once in Supabase → SQL Editor → New query → paste → Run. Safe to re-run.
--
-- Adds:
--   • kennels: the 42 physical rooms (Norte 1–21, Sur A–U), same names as Ops.
--   • reservation_rooms.kennel_id: which kennel each booked room sleeps in.
--   • reservations: staff notes, discount, cancellation info, source, updated_at.
--   • pms_quote(): price + availability for a stay, without writing anything.
--   • update_reservation(): change dates/dogs/extras/plan with full repricing,
--     under the SAME advisory lock as create_reservation(), so a staff edit and
--     an online booking can never take the last kennel at the same time.
--   • assign_kennel(): put a booked room in a kennel, refusing double-booking.
-- create_reservation() (used by the live booking page) is NOT changed.

-- ---------------------------------------------------------------------------
-- kennels
-- ---------------------------------------------------------------------------
create table if not exists kennels (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,                       -- '1'..'21', 'A'..'U'
  wing       text not null check (wing in ('Norte', 'Sur')),
  sort_order int  not null,
  active     boolean not null default true
);
alter table kennels enable row level security;

insert into kennels (code, wing, sort_order)
select g::text, 'Norte', g from generate_series(1, 21) g
on conflict (code) do nothing;
insert into kennels (code, wing, sort_order)
select chr(64 + g), 'Sur', 100 + g from generate_series(1, 21) g
on conflict (code) do nothing;

alter table reservation_rooms
  add column if not exists kennel_id uuid references kennels(id) on delete set null;
create index if not exists reservation_rooms_kennel_idx on reservation_rooms (kennel_id);
create index if not exists reservation_rooms_res_idx    on reservation_rooms (reservation_id);

-- ---------------------------------------------------------------------------
-- reservations: staff fields
-- ---------------------------------------------------------------------------
alter table reservations
  add column if not exists internal_notes  text,
  add column if not exists discount_cents  int  not null default 0 check (discount_cents >= 0),
  add column if not exists discount_reason text,
  add column if not exists cancelled_at    timestamptz,
  add column if not exists cancel_reason   text,
  add column if not exists source          text not null default 'web',  -- web | staff | mews
  add column if not exists updated_at      timestamptz not null default now();

-- ---------------------------------------------------------------------------
-- pms_quote: the price and availability of a stay. Pure read.
-- p_exclude = a reservation to leave out of the availability count (the one
-- being edited), so moving a booking doesn't collide with itself.
-- ---------------------------------------------------------------------------
create or replace function pms_quote(
  p_check_in    date,
  p_check_out   date,
  p_rate_plan   uuid,
  p_share       boolean,
  p_dog_count   int,
  p_service_ids uuid[],
  p_exclude     uuid default null
) returns jsonb
language plpgsql stable
as $$
declare
  v_total_rooms int;
  v_max_dogs    int;
  v_weekday     int;
  v_weekend     int;
  v_free_hours  int;
  v_nights      int;
  v_per_dog     int := 0;
  v_weekend_n   int := 0;
  v_services    int := 0;
  v_rooms       int;
  v_max_used    int;
  v_lines       jsonb := '[]'::jsonb;
  d             date;
  svc           record;
begin
  if p_check_in is null or p_check_out is null or p_check_out <= p_check_in then
    raise exception 'invalid_range';
  end if;
  if coalesce(p_dog_count, 0) <= 0 then raise exception 'no_dogs'; end if;

  select total_rooms, max_dogs_per_room into v_total_rooms, v_max_dogs from config where id = 1;
  select weekday_price_cents, weekend_price_cents, free_cancellation_hours
    into v_weekday, v_weekend, v_free_hours
    from rate_plans where id = p_rate_plan;
  if v_weekday is null then raise exception 'invalid_rate_plan'; end if;

  v_nights := p_check_out - p_check_in;
  d := p_check_in;
  while d < p_check_out loop
    if extract(dow from d) in (0, 5, 6) then
      v_per_dog := v_per_dog + v_weekend;
      v_weekend_n := v_weekend_n + 1;
    else
      v_per_dog := v_per_dog + v_weekday;
    end if;
    d := d + 1;
  end loop;

  v_rooms := case when p_share
    then ceil(p_dog_count::numeric / greatest(1, v_max_dogs))::int
    else p_dog_count end;

  select coalesce(max(used), 0) into v_max_used from (
    select
      (select coalesce(sum(r.rooms_consumed), 0) from reservations r
         where r.status <> 'cancelled'
           and r.id is distinct from p_exclude
           and r.check_in <= gs::date and gs::date < r.check_out)
      + (select coalesce(sum(b.rooms), 0) from blocks b
         where b.start_date <= gs::date and gs::date < b.end_date) as used
    from generate_series(p_check_in, p_check_out - 1, interval '1 day') gs
  ) t;

  for svc in
    select id, name, price_cents, billing from services
    where id = any(coalesce(p_service_ids, '{}')) order by sort_order
  loop
    v_services := v_services + svc.price_cents * (case when svc.billing = 'per_night' then v_nights else 1 end);
    v_lines := v_lines || jsonb_build_object(
      'service_id', svc.id, 'name', svc.name,
      'price_cents', svc.price_cents * (case when svc.billing = 'per_night' then v_nights else 1 end));
  end loop;

  return jsonb_build_object(
    'nights',              v_nights,
    'weekend_nights',      v_weekend_n,
    'weekday_price_cents', v_weekday,
    'weekend_price_cents', v_weekend,
    'per_dog_cents',       v_per_dog,
    'dog_count',           p_dog_count,
    'subtotal_cents',      v_per_dog * p_dog_count,
    'services_cents',      v_services,
    'services',            v_lines,
    'rooms',               v_rooms,
    'free_rooms',          v_total_rooms - v_max_used,
    'available',           (v_total_rooms - v_max_used) >= v_rooms,
    'free_cancellation_hours', v_free_hours
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- kennel_is_free: no other live booking sits in this kennel on these nights.
-- ---------------------------------------------------------------------------
create or replace function kennel_is_free(
  p_kennel uuid, p_from date, p_to date, p_exclude uuid default null
) returns boolean
language sql stable
as $$
  select not exists (
    select 1
    from reservation_rooms rr
    join reservations r on r.id = rr.reservation_id
    where rr.kennel_id = p_kennel
      and r.status <> 'cancelled'
      and r.id is distinct from p_exclude
      and r.check_in < p_to and r.check_out > p_from
  );
$$;

-- ---------------------------------------------------------------------------
-- update_reservation: staff edit with full repricing.
-- Rewrites the booking's rooms/dogs/extras. Kennels already assigned are kept
-- (by room order) as long as they are still free on the new dates.
-- ---------------------------------------------------------------------------
create or replace function update_reservation(
  p_res              uuid,
  p_check_in         date,
  p_check_out        date,
  p_rate_plan        uuid,
  p_share            boolean,
  p_dog_ids          uuid[],
  p_service_ids      uuid[],
  p_special_requests text,
  p_internal_notes   text,
  p_discount_cents   int,
  p_discount_reason  text
) returns jsonb
language plpgsql
as $$
declare
  v_status     reservation_status;
  v_quote      jsonb;
  v_max_dogs   int;
  v_dog_count  int;
  v_per_room   int;
  v_room       uuid;
  v_kennels    uuid[];
  v_kennel     uuid;
  v_subtotal   int;
  v_services   int;
  v_discount   int := greatest(0, coalesce(p_discount_cents, 0));
  v_free_hours int;
  i            int := 0;
  dog          uuid;
  line         jsonb;
begin
  perform pg_advisory_xact_lock(424242);  -- same lock as create_reservation()

  select status into v_status from reservations where id = p_res for update;
  if v_status is null then raise exception 'not_found'; end if;
  if v_status in ('cancelled', 'checked_out') then raise exception 'not_editable'; end if;

  -- de-duplicate dogs, keep order
  select coalesce(array_agg(x order by first_pos), '{}') into p_dog_ids
  from (select x, min(ord) first_pos from unnest(p_dog_ids) with ordinality u(x, ord) group by x) s;
  v_dog_count := coalesce(array_length(p_dog_ids, 1), 0);

  v_quote := pms_quote(p_check_in, p_check_out, p_rate_plan, p_share, v_dog_count, p_service_ids, p_res);
  if not (v_quote->>'available')::boolean then raise exception 'no_availability'; end if;

  v_subtotal := (v_quote->>'subtotal_cents')::int;
  v_services := (v_quote->>'services_cents')::int;
  if v_discount > v_subtotal + v_services then raise exception 'discount_too_large'; end if;
  v_free_hours := (v_quote->>'free_cancellation_hours')::int;

  -- remember current kennels, in room order
  select coalesce(array_agg(kennel_id order by room_index), '{}') into v_kennels
  from reservation_rooms where reservation_id = p_res;

  update reservations set
    check_in              = p_check_in,
    check_out             = p_check_out,
    rate_plan_id          = p_rate_plan,
    rooms_consumed        = (v_quote->>'rooms')::int,
    subtotal_cents        = v_subtotal,
    services_cents        = v_services,
    discount_cents        = v_discount,
    discount_reason       = case when v_discount > 0 then nullif(trim(p_discount_reason), '') end,
    total_cents           = v_subtotal + v_services - v_discount,
    cancellation_deadline = case when v_free_hours is null then null
                                 else p_check_in::timestamptz - make_interval(hours => v_free_hours) end,
    special_requests      = p_special_requests,
    internal_notes        = p_internal_notes,
    updated_at            = now()
  where id = p_res;

  delete from reservation_services where reservation_id = p_res;
  delete from reservation_dogs     where reservation_id = p_res;
  delete from reservation_rooms    where reservation_id = p_res;

  select max_dogs_per_room into v_max_dogs from config where id = 1;
  v_per_room := case when p_share then greatest(1, v_max_dogs) else 1 end;

  foreach dog in array p_dog_ids loop
    if i % v_per_room = 0 then
      v_kennel := v_kennels[(i / v_per_room) + 1];
      if v_kennel is not null and not kennel_is_free(v_kennel, p_check_in, p_check_out, p_res) then
        v_kennel := null;
      end if;
      insert into reservation_rooms(reservation_id, room_index, kennel_id)
      values (p_res, (i / v_per_room) + 1, v_kennel) returning id into v_room;
    end if;
    insert into reservation_dogs(reservation_id, dog_id, reservation_room_id, nights, price_cents)
    values (p_res, dog, v_room, (v_quote->>'nights')::int, (v_quote->>'per_dog_cents')::int);
    i := i + 1;
  end loop;

  for line in select * from jsonb_array_elements(v_quote->'services') loop
    insert into reservation_services(reservation_id, service_id, qty, price_cents)
    values (p_res, (line->>'service_id')::uuid, 1, (line->>'price_cents')::int);
  end loop;

  return v_quote;
end;
$$;

-- ---------------------------------------------------------------------------
-- assign_kennel: put one booked room into a kennel (or clear it with null).
-- ---------------------------------------------------------------------------
create or replace function assign_kennel(p_room uuid, p_kennel uuid)
returns void
language plpgsql
as $$
declare
  v_res uuid;
  v_in  date;
  v_out date;
begin
  perform pg_advisory_xact_lock(424242);

  select rr.reservation_id, r.check_in, r.check_out into v_res, v_in, v_out
  from reservation_rooms rr join reservations r on r.id = rr.reservation_id
  where rr.id = p_room;
  if v_res is null then raise exception 'not_found'; end if;

  if p_kennel is not null then
    if not exists (select 1 from kennels where id = p_kennel and active) then
      raise exception 'invalid_kennel';
    end if;
    if exists (select 1 from reservation_rooms
               where reservation_id = v_res and kennel_id = p_kennel and id <> p_room) then
      raise exception 'kennel_taken';
    end if;
    if not kennel_is_free(p_kennel, v_in, v_out, v_res) then
      raise exception 'kennel_taken';
    end if;
  end if;

  update reservation_rooms set kennel_id = p_kennel where id = p_room;
  update reservations set updated_at = now() where id = v_res;
end;
$$;

-- These functions are for the server (service_role) only.
revoke all on function pms_quote(date, date, uuid, boolean, int, uuid[], uuid)        from public, anon, authenticated;
revoke all on function kennel_is_free(uuid, date, date, uuid)                          from public, anon, authenticated;
revoke all on function update_reservation(uuid, date, date, uuid, boolean, uuid[], uuid[], text, text, int, text) from public, anon, authenticated;
revoke all on function assign_kennel(uuid, uuid)                                       from public, anon, authenticated;
grant execute on function pms_quote(date, date, uuid, boolean, int, uuid[], uuid)        to service_role;
grant execute on function kennel_is_free(uuid, date, date, uuid)                          to service_role;
grant execute on function update_reservation(uuid, date, date, uuid, boolean, uuid[], uuid[], text, text, int, text) to service_role;
grant execute on function assign_kennel(uuid, uuid)                                       to service_role;
