-- StudyX Visual Study Lounges: additive migration; does not delete existing data.
alter table public.study_rooms add column if not exists wallpaper_key text not null default 'aurora';
do $$ begin
 if not exists(select 1 from pg_constraint where conname='study_rooms_wallpaper_key_check') then
  alter table public.study_rooms add constraint study_rooms_wallpaper_key_check
   check (wallpaper_key in ('aurora','sunset','ocean','forest','galaxy','royal'));
 end if;
end $$;

create table if not exists public.room_tasks (
 id uuid primary key default gen_random_uuid(),
 room_id uuid not null references public.study_rooms(id) on delete cascade,
 created_by uuid not null references auth.users(id) on delete cascade,
 title text not null check (char_length(title) between 1 and 180),
 is_done boolean not null default false,
 created_at timestamptz not null default now()
);
alter table public.room_tasks enable row level security;
drop policy if exists "room_tasks_member_read" on public.room_tasks;
create policy "room_tasks_member_read" on public.room_tasks for select to authenticated
using (exists(select 1 from public.room_participants rp where rp.room_id=room_tasks.room_id and rp.user_id=auth.uid()));
drop policy if exists "room_tasks_member_insert" on public.room_tasks;
create policy "room_tasks_member_insert" on public.room_tasks for insert to authenticated
with check (created_by=auth.uid() and exists(select 1 from public.room_participants rp where rp.room_id=room_tasks.room_id and rp.user_id=auth.uid()));
drop policy if exists "room_tasks_member_update" on public.room_tasks;
create policy "room_tasks_member_update" on public.room_tasks for update to authenticated
using (exists(select 1 from public.room_participants rp where rp.room_id=room_tasks.room_id and rp.user_id=auth.uid()))
with check (exists(select 1 from public.room_participants rp where rp.room_id=room_tasks.room_id and rp.user_id=auth.uid()));

create table if not exists public.studyx_coin_wallets (
 user_id uuid primary key references auth.users(id) on delete cascade,
 balance integer not null default 0 check (balance >= 0),
 updated_at timestamptz not null default now()
);
alter table public.studyx_coin_wallets enable row level security;
drop policy if exists "studyx_wallet_read_own" on public.studyx_coin_wallets;
create policy "studyx_wallet_read_own" on public.studyx_coin_wallets for select to authenticated using (user_id=auth.uid());

create table if not exists public.studyx_coin_transactions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 amount integer not null,
 reason text not null,
 created_at timestamptz not null default now()
);
alter table public.studyx_coin_transactions enable row level security;
drop policy if exists "studyx_coin_transactions_read_own" on public.studyx_coin_transactions;
create policy "studyx_coin_transactions_read_own" on public.studyx_coin_transactions for select to authenticated using (user_id=auth.uid());

create table if not exists public.studyx_gift_catalog (
 id text primary key,
 name text not null,
 emoji text not null,
 price integer not null check (price > 0),
 active boolean not null default true
);
insert into public.studyx_gift_catalog(id,name,emoji,price) values
 ('star','Shining Star','⭐',5),('flower','Lovely Flower','🌷',10),('trophy','Golden Trophy','🏆',25)
on conflict(id) do update set name=excluded.name,emoji=excluded.emoji,price=excluded.price,active=true;

create table if not exists public.studyx_room_gifts (
 id uuid primary key default gen_random_uuid(),
 room_id uuid not null references public.study_rooms(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 gift_id text not null references public.studyx_gift_catalog(id),
 created_at timestamptz not null default now(),
 check(sender_id<>recipient_id)
);
alter table public.studyx_room_gifts enable row level security;
drop policy if exists "studyx_room_gifts_member_read" on public.studyx_room_gifts;
create policy "studyx_room_gifts_member_read" on public.studyx_room_gifts for select to authenticated
using (exists(select 1 from public.room_participants rp where rp.room_id=studyx_room_gifts.room_id and rp.user_id=auth.uid()));

create or replace function public.studyx_claim_daily_coins()
returns integer language plpgsql security definer set search_path=public
as $$
declare v_user uuid:=auth.uid(); v_balance integer;
begin
 if v_user is null then raise exception 'Sign in required'; end if;
 insert into public.studyx_coin_wallets(user_id,balance) values(v_user,0) on conflict(user_id) do nothing;
 if exists(select 1 from public.studyx_coin_transactions where user_id=v_user and reason='daily_checkin' and created_at >= date_trunc('day',now())) then
   raise exception 'Daily reward already claimed';
 end if;
 update public.studyx_coin_wallets set balance=balance+10,updated_at=now() where user_id=v_user returning balance into v_balance;
 insert into public.studyx_coin_transactions(user_id,amount,reason) values(v_user,10,'daily_checkin');
 return v_balance;
end; $$;

create or replace function public.studyx_send_room_gift(p_room_id uuid,p_recipient_id uuid,p_gift_id text)
returns integer language plpgsql security definer set search_path=public
as $$
declare v_user uuid:=auth.uid(); v_price integer; v_balance integer;
begin
 if v_user is null then raise exception 'Sign in required'; end if;
 if p_recipient_id=v_user then raise exception 'You cannot gift yourself'; end if;
 if not exists(select 1 from public.room_participants where room_id=p_room_id and user_id=v_user)
   or not exists(select 1 from public.room_participants where room_id=p_room_id and user_id=p_recipient_id) then
   raise exception 'Both users must be in this room';
 end if;
 select price into v_price from public.studyx_gift_catalog where id=p_gift_id and active=true;
 if v_price is null then raise exception 'Gift is unavailable'; end if;
 insert into public.studyx_coin_wallets(user_id,balance) values(v_user,0) on conflict(user_id) do nothing;
 select balance into v_balance from public.studyx_coin_wallets where user_id=v_user for update;
 if v_balance < v_price then raise exception 'Not enough coins'; end if;
 update public.studyx_coin_wallets set balance=balance-v_price,updated_at=now() where user_id=v_user returning balance into v_balance;
 insert into public.studyx_coin_transactions(user_id,amount,reason) values(v_user,-v_price,'gift_sent:'||p_gift_id);
 insert into public.studyx_room_gifts(room_id,sender_id,recipient_id,gift_id) values(p_room_id,v_user,p_recipient_id,p_gift_id);
 return v_balance;
end; $$;

revoke all on function public.studyx_claim_daily_coins() from public;
grant execute on function public.studyx_claim_daily_coins() to authenticated;
revoke all on function public.studyx_send_room_gift(uuid,uuid,text) from public;
grant execute on function public.studyx_send_room_gift(uuid,uuid,text) to authenticated;
