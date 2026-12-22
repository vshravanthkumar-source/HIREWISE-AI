-- HireWise AI — Supabase PostgreSQL Schema
-- Run this in Supabase Dashboard -> SQL Editor before enabling backend sync.
-- Row Level Security (RLS) is enabled with no public policies so the publishable/anon
-- key cannot read or write sensitive data. The Express backend accesses these tables
-- using SUPABASE_SERVICE_ROLE_KEY (server-side only).

create table if not exists public.organizations (
  id text primary key,
  name text not null,
  logo_text text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.users (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete cascade,
  name text not null,
  email text not null unique,
  role text not null check (role in ('Admin', 'Recruiter', 'Viewer')),
  avatar_url text not null default '',
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_users_org on public.users(organization_id);

create table if not exists public.jobs (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete cascade,
  title text not null,
  status text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_jobs_org on public.jobs(organization_id);

create table if not exists public.candidates (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete cascade,
  job_id text not null references public.jobs(id) on delete cascade,
  status text not null,
  name text not null default '',
  email text not null default '',
  total_score numeric,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_candidates_org_job on public.candidates(organization_id, job_id);

create table if not exists public.interviews (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete cascade,
  candidate_id text,
  job_id text,
  status text not null default '',
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.org_settings (
  organization_id text primary key references public.organizations(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_threads (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete cascade,
  user_id text,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id text primary key,
  thread_id text not null references public.chat_threads(id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.api_tokens (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete cascade,
  user_id text not null references public.users(id) on delete cascade,
  name text not null,
  token_prefix text not null,
  token_hash text not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table if not exists public.invites (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete cascade,
  email text not null,
  role text not null check (role in ('Admin', 'Recruiter', 'Viewer')),
  invited_by text not null,
  status text not null check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now()
);

create table if not exists public.refresh_tokens (
  token text primary key,
  user_id text not null references public.users(id) on delete cascade,
  expires_at timestamptz not null
);

-- Lock down all tables against direct anon/publishable key access.
alter table public.organizations enable row level security;
alter table public.users enable row level security;
alter table public.jobs enable row level security;
alter table public.candidates enable row level security;
alter table public.interviews enable row level security;
alter table public.org_settings enable row level security;
alter table public.chat_threads enable row level security;
alter table public.chat_messages enable row level security;
alter table public.audit_logs enable row level security;
alter table public.api_tokens enable row level security;
alter table public.invites enable row level security;
alter table public.refresh_tokens enable row level security;

-- Refresh PostgREST schema cache immediately so the API recognizes new tables.
notify pgrst, 'reload schema';

