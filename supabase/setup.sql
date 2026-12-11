create table if not exists public.vocabulary_library (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null default 0,
 content jsonb not null
);
alter table public.vocabulary_library enable row level security;
revoke all on public.vocabulary_library from anon, authenticated;
grant select,insert,update on public.vocabulary_library to service_role;
