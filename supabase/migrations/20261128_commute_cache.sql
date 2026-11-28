-- Zwischenspeicher für RMV-Fahrplanabfragen des Kalender-Feeds.
-- Nur die Edge Function (service role) liest und schreibt; für App-Nutzer gibt es keinen Zugriff.
create table if not exists public.commute_cache (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null check (char_length(key) <= 400),
  result jsonb,
  fetched_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.commute_cache enable row level security;
revoke all on public.commute_cache from anon, authenticated;
