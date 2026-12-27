-- Additive StudyX growth modules. Existing tables/data are not dropped or changed.
create table if not exists public.studyx_learning_goals (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, title text not null check(char_length(title) between 1 and 160), description text, target_date date, status text not null default 'active' check(status in ('active','completed','paused')), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.studyx_goal_milestones (id uuid primary key default gen_random_uuid(), goal_id uuid not null references public.studyx_learning_goals(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, title text not null check(char_length(title) between 1 and 180), is_completed boolean not null default false, completed_at timestamptz, created_at timestamptz not null default now());
create table if not exists public.studyx_habits (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, title text not null check(char_length(title) between 1 and 140), frequency text not null default 'Daily', created_at timestamptz not null default now());
create table if not exists public.studyx_habit_logs (id uuid primary key default gen_random_uuid(), habit_id uuid not null references public.studyx_habits(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, log_date date not null default current_date, completed boolean not null default true, created_at timestamptz not null default now(), unique(habit_id,log_date));
create table if not exists public.studyx_achievements (id text primary key, name text not null, description text not null default '', icon text not null default '★', xp_reward integer not null default 0 check(xp_reward>=0), created_at timestamptz not null default now());
create table if not exists public.studyx_user_achievements (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, achievement_id text not null references public.studyx_achievements(id) on delete cascade, earned_at timestamptz not null default now(), unique(user_id,achievement_id));
create table if not exists public.studyx_marketplace_listings (id uuid primary key default gen_random_uuid(), seller_id uuid not null references auth.users(id) on delete cascade, title text not null check(char_length(title) between 1 and 160), description text not null default '', category text not null default 'Other', price numeric(10,2) not null default 0 check(price>=0), currency text not null default 'USD', status text not null default 'published' check(status in ('draft','published','archived')), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists studyx_goals_user_created_idx on public.studyx_learning_goals(user_id,created_at desc);
create index if not exists studyx_milestones_goal_idx on public.studyx_goal_milestones(goal_id,created_at);
create index if not exists studyx_habits_user_idx on public.studyx_habits(user_id,created_at desc);
create index if not exists studyx_habit_logs_user_date_idx on public.studyx_habit_logs(user_id,log_date desc);
create index if not exists studyx_marketplace_status_created_idx on public.studyx_marketplace_listings(status,created_at desc);

alter table public.studyx_learning_goals enable row level security;
alter table public.studyx_goal_milestones enable row level security;
alter table public.studyx_habits enable row level security;
alter table public.studyx_habit_logs enable row level security;
alter table public.studyx_achievements enable row level security;
alter table public.studyx_user_achievements enable row level security;
alter table public.studyx_marketplace_listings enable row level security;

-- Owner-only personal data policies.
drop policy if exists studyx_goals_owner_all on public.studyx_learning_goals;
create policy studyx_goals_owner_all on public.studyx_learning_goals for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
drop policy if exists studyx_milestones_owner_all on public.studyx_goal_milestones;
create policy studyx_milestones_owner_all on public.studyx_goal_milestones for all to authenticated using(user_id=auth.uid() and exists(select 1 from public.studyx_learning_goals g where g.id=goal_id and g.user_id=auth.uid())) with check(user_id=auth.uid() and exists(select 1 from public.studyx_learning_goals g where g.id=goal_id and g.user_id=auth.uid()));
drop policy if exists studyx_habits_owner_all on public.studyx_habits;
create policy studyx_habits_owner_all on public.studyx_habits for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
drop policy if exists studyx_habit_logs_owner_all on public.studyx_habit_logs;
create policy studyx_habit_logs_owner_all on public.studyx_habit_logs for all to authenticated using(user_id=auth.uid() and exists(select 1 from public.studyx_habits h where h.id=habit_id and h.user_id=auth.uid())) with check(user_id=auth.uid() and exists(select 1 from public.studyx_habits h where h.id=habit_id and h.user_id=auth.uid()));
-- Achievement catalogue is readable by signed-in students; award records are server-managed.
drop policy if exists studyx_achievements_read on public.studyx_achievements;
create policy studyx_achievements_read on public.studyx_achievements for select to authenticated using(true);
drop policy if exists studyx_user_achievements_read_own on public.studyx_user_achievements;
create policy studyx_user_achievements_read_own on public.studyx_user_achievements for select to authenticated using(user_id=auth.uid());
-- Published resources are visible to signed-in users; sellers control their own listings.
drop policy if exists studyx_marketplace_read on public.studyx_marketplace_listings;
create policy studyx_marketplace_read on public.studyx_marketplace_listings for select to authenticated using(status='published' or seller_id=auth.uid());
drop policy if exists studyx_marketplace_owner_write on public.studyx_marketplace_listings;
create policy studyx_marketplace_owner_write on public.studyx_marketplace_listings for all to authenticated using(seller_id=auth.uid()) with check(seller_id=auth.uid());

grant select,insert,update,delete on public.studyx_learning_goals to authenticated;
grant select,insert,update,delete on public.studyx_goal_milestones to authenticated;
grant select,insert,update,delete on public.studyx_habits to authenticated;
grant select,insert,update,delete on public.studyx_habit_logs to authenticated;
grant select on public.studyx_achievements,public.studyx_user_achievements to authenticated;
grant select,insert,update,delete on public.studyx_marketplace_listings to authenticated;

insert into public.studyx_achievements(id,name,description,icon,xp_reward) values
('first-goal','Goal Setter','Create your first learning goal.','🎯',20),
('habit-builder','Habit Builder','Build a consistent study habit.','🌱',30),
('focus-starter','Focus Starter','Complete your first focus session.','⏱️',20),
('note-maker','Note Maker','Create and maintain useful study notes.','📝',20),
('quiz-explorer','Quiz Explorer','Practice with your first quiz.','🧠',25)
on conflict(id) do nothing;

-- Repair baseline owner-scoped access for known personal tables used by the app.
-- This is additive and only applies where a user_id column actually exists.
do $$
declare t text;
begin
  foreach t in array array['tasks','study_notes','study_sessions','subjects','notifications','flashcards','quizzes','study_files','saved_videos'] loop
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name='user_id') then
      execute format('alter table public.%I enable row level security', t);
      execute format('drop policy if exists studyx_owner_access on public.%I', t);
      execute format('create policy studyx_owner_access on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    end if;
  end loop;
end $$;
