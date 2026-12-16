create type public.app_role as enum ('admin','teacher','student');
create table public.profiles (id uuid primary key references auth.users(id) on delete restrict, display_name text not null, role public.app_role not null, active boolean not null default true, timezone text not null default 'Asia/Kolkata', created_at timestamptz not null default now());
create table public.academy_settings (id boolean primary key default true check (id), timezone text not null default 'Asia/Kolkata', default_cw_day smallint not null default 1 check(default_cw_day between 0 and 6), weekly_rest_day smallint not null default 6 check(weekly_rest_day between 0 and 6), default_passing_percentage numeric(5,2) not null default 70 check(default_passing_percentage between 0 and 100));
insert into public.academy_settings(id) values (true) on conflict do nothing;
alter table public.profiles enable row level security;
create policy "users read own profile" on public.profiles for select to authenticated using (id=auth.uid());
create policy "users update own name" on public.profiles for update to authenticated using (id=auth.uid()) with check (id=auth.uid() and role=(select role from public.profiles where id=auth.uid()));
