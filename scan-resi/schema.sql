-- ScanResi — skema database (jalankan di Supabase: SQL Editor → New query → Run).
-- Gunakan PROYEK SUPABASE TERSENDIRI untuk ScanResi agar terpisah dari aplikasi lain.

create table if not exists public.resi (
  id          text primary key,
  no          text not null unique,            -- nomor resi unik → scan ganda dari perangkat mana pun pasti terdeteksi
  status      text not null,
  waktu       timestamptz not null default now(),
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);
create index if not exists resi_waktu_idx on public.resi (waktu desc);
create index if not exists resi_status_idx on public.resi (status);
create index if not exists resi_updated_idx on public.resi (updated_at);

create table if not exists public.app_settings (
  id          text primary key,
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);

-- updated_at otomatis
create or replace function public.sr_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists resi_touch on public.resi;
create trigger resi_touch before insert or update on public.resi for each row execute function public.sr_touch();
drop trigger if exists settings_touch on public.app_settings;
create trigger settings_touch before insert or update on public.app_settings for each row execute function public.sr_touch();

-- keamanan: hanya pengguna yang sudah login yang bisa membaca / menulis
alter table public.resi enable row level security;
alter table public.app_settings enable row level security;
drop policy if exists "login boleh semua" on public.resi;
create policy "login boleh semua" on public.resi for all to authenticated using (true) with check (true);
drop policy if exists "login boleh semua" on public.app_settings;
create policy "login boleh semua" on public.app_settings for all to authenticated using (true) with check (true);

-- realtime: perubahan langsung muncul di semua perangkat
do $$ begin
  alter publication supabase_realtime add table public.resi;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.app_settings;
exception when duplicate_object then null; end $$;
