-- TaskWindow AI website maintenance agent: audit history only; no automatic site edits.
create table if not exists public.website_agent_audits (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  status_code integer,
  response_ms integer,
  page_title text,
  findings jsonb not null default '[]'::jsonb,
  summary text,
  model text
);

alter table public.website_agent_audits enable row level security;

drop policy if exists "Admins can read website agent audits" on public.website_agent_audits;
create policy "Admins can read website agent audits"
  on public.website_agent_audits for select
  to authenticated
  using (public.get_my_role() = 'admin');

-- Inserts are performed by the Edge Function using the service role key.
