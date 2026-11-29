-- ============================================================================
-- VoiceHelp - Non-destructive trigger fix for tracking_code generation
-- Fixes PostgreSQL 42883 ("function gen_random_bytes(integer) does not exist")
-- when pgcrypto is installed in Supabase's `extensions` schema rather than `public`.
-- Safe to run on existing databases: preserves all tables, data, and RLS.
-- ============================================================================

create or replace function public.assign_complaint_defaults()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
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
      candidate := 'VH-' || year_str || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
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
