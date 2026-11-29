-- ============================================================================
-- VoiceHelp - AI-Powered Multilingual Civic Complaint Assistant
-- Initial PostgreSQL Schema, Triggers, RPC, and Row Level Security (RLS)
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. PROFILES TABLE
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  email text not null,
  role text not null default 'citizen' check (role in ('citizen', 'admin')),
  created_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_email on public.profiles(email);

-- ----------------------------------------------------------------------------
-- 2. COMPLAINTS TABLE
-- ----------------------------------------------------------------------------
create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  tracking_code text unique not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) >= 3),
  description text not null check (char_length(trim(description)) >= 10),
  original_text text not null check (char_length(trim(original_text)) >= 3),
  category text not null check (
    category in (
      'Water Supply',
      'Road Damage',
      'Garbage Disposal',
      'Streetlight Problems',
      'Drainage Problems',
      'Electricity Problems',
      'Public Sanitation',
      'Other Civic Issues'
    )
  ),
  language text not null check (language in ('Tamil', 'English', 'Hindi', 'Telugu')),
  state text not null check (char_length(trim(state)) >= 2),
  district text not null check (char_length(trim(district)) >= 2),
  city text not null default '',
  locality text not null check (char_length(trim(locality)) >= 2),
  street text not null check (char_length(trim(street)) >= 2),
  landmark text,
  status text not null default 'Submitted' check (
    status in ('Submitted', 'Under Review', 'In Progress', 'Resolved', 'Rejected')
  ),
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_complaints_user_id on public.complaints(user_id);
create index if not exists idx_complaints_tracking_code on public.complaints(tracking_code);
create index if not exists idx_complaints_status on public.complaints(status);
create index if not exists idx_complaints_category on public.complaints(category);
create index if not exists idx_complaints_created_at on public.complaints(created_at desc);

-- ----------------------------------------------------------------------------
-- 3. COMPLAINT HISTORY TABLE
-- ----------------------------------------------------------------------------
create table if not exists public.complaint_history (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  previous_status text check (
    previous_status is null or
    previous_status in ('Submitted', 'Under Review', 'In Progress', 'Resolved', 'Rejected')
  ),
  new_status text not null check (
    new_status in ('Submitted', 'Under Review', 'In Progress', 'Resolved', 'Rejected')
  ),
  admin_comment text,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_complaint_history_complaint_id on public.complaint_history(complaint_id);
create index if not exists idx_complaint_history_updated_at on public.complaint_history(updated_at asc);

-- ----------------------------------------------------------------------------
-- 4. SECURITY HELPER FUNCTIONS
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

-- Auto-create citizen profile on auth.users signup (never trusts client role)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  derived_name text;
begin
  derived_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    split_part(coalesce(new.email, 'Citizen'), '@', 1)
  );

  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    derived_name,
    coalesce(new.email, ''),
    'citizen'
  )
  on conflict (id) do update
    set email = excluded.email;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Prevent privilege escalation via profile updates
create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    if coalesce(auth.role(), '') <> 'service_role'
       and current_user not in ('postgres', 'supabase_admin') then
      raise exception 'Forbidden: profile role can only be modified by system administrators.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_role_escalation on public.profiles;
create trigger trg_prevent_profile_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_role_escalation();

-- Generate human-friendly unique tracking code (e.g. VH-2026-A3F9B2)
create or replace function public.assign_complaint_defaults()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  candidate text;
  year_str text;
  attempts int := 0;
begin
  -- Always enforce initial Submitted status on insert
  new.status := 'Submitted';

  if new.tracking_code is null or trim(new.tracking_code) = '' then
    year_str := to_char(now() at time zone 'UTC', 'YYYY');
    loop
      attempts := attempts + 1;
      candidate := 'VH-' || year_str || '-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6));
      exit when not exists (select 1 from public.complaints where tracking_code = candidate);
      if attempts > 10 then
        candidate := 'VH-' || year_str || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
        exit;
      end if;
    end loop;
    new.tracking_code := candidate;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_assign_complaint_defaults on public.complaints;
create trigger trg_assign_complaint_defaults
  before insert on public.complaints
  for each row execute function public.assign_complaint_defaults();

-- Enforce status update permissions and auto-update updated_at
create or replace function public.enforce_complaint_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'Forbidden: complaint ownership cannot be transferred.';
  end if;

  if new.status is distinct from old.status then
    if not public.is_admin()
       and coalesce(auth.role(), '') <> 'service_role'
       and current_user not in ('postgres', 'supabase_admin') then
      raise exception 'Forbidden: only authorized administrators can update complaint status.';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_enforce_complaint_update on public.complaints;
create trigger trg_enforce_complaint_update
  before update on public.complaints
  for each row execute function public.enforce_complaint_update();

-- Automatically log initial status history on complaint insert
create or replace function public.create_initial_complaint_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.complaint_history (
    complaint_id,
    previous_status,
    new_status,
    admin_comment,
    updated_by
  ) values (
    new.id,
    null,
    new.status,
    'Complaint registered by citizen (demonstration prototype).',
    new.user_id
  );
  return new;
end;
$$;

drop trigger if exists trg_create_initial_complaint_history on public.complaints;
create trigger trg_create_initial_complaint_history
  after insert on public.complaints
  for each row execute function public.create_initial_complaint_history();

-- Atomic Admin RPC to update complaint status + record history
create or replace function public.admin_update_complaint_status(
  p_complaint_id uuid,
  p_new_status text,
  p_admin_comment text default null
)
returns public.complaints
language plpgsql
security definer
set search_path = public
as $$
declare
  v_complaint public.complaints;
  v_prev_status text;
begin
  if not public.is_admin() then
    raise exception 'Forbidden: administrator authorization required.';
  end if;

  if p_new_status not in ('Submitted', 'Under Review', 'In Progress', 'Resolved', 'Rejected') then
    raise exception 'Invalid complaint status: %', p_new_status;
  end if;

  select * into v_complaint
  from public.complaints
  where id = p_complaint_id
  for update;

  if not found then
    raise exception 'Complaint not found.';
  end if;

  v_prev_status := v_complaint.status;

  update public.complaints
  set status = p_new_status,
      updated_at = now()
  where id = p_complaint_id
  returning * into v_complaint;

  insert into public.complaint_history (
    complaint_id,
    previous_status,
    new_status,
    admin_comment,
    updated_by
  ) values (
    p_complaint_id,
    v_prev_status,
    p_new_status,
    nullif(trim(coalesce(p_admin_comment, '')), ''),
    auth.uid()
  );

  return v_complaint;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.complaints enable row level security;
alter table public.complaint_history enable row level security;

-- Profiles policies
drop policy if exists "Users can view own profile or admin can view all" on public.profiles;
create policy "Users can view own profile or admin can view all"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id and role = 'citizen');

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Complaints policies
drop policy if exists "Users can view own complaints or admin can view all" on public.complaints;
create policy "Users can view own complaints or admin can view all"
  on public.complaints for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can insert own complaints" on public.complaints;
create policy "Users can insert own complaints"
  on public.complaints for insert
  with check (auth.uid() = user_id and status = 'Submitted');

drop policy if exists "Only admins can update complaints" on public.complaints;
create policy "Only admins can update complaints"
  on public.complaints for update
  using (public.is_admin())
  with check (public.is_admin());

-- Complaint History policies
drop policy if exists "Users can view own complaint history or admin can view all" on public.complaint_history;
create policy "Users can view own complaint history or admin can view all"
  on public.complaint_history for select
  using (
    public.is_admin()
    or exists (
      select 1
      from public.complaints c
      where c.id = complaint_history.complaint_id
        and c.user_id = auth.uid()
    )
  );

drop policy if exists "Only admins can insert complaint history" on public.complaint_history;
create policy "Only admins can insert complaint history"
  on public.complaint_history for insert
  with check (public.is_admin());
