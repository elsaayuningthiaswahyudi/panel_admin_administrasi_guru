-- ============================================================================
-- Skema Database Supabase — Sinkronisasi 2 Arah SiAdmin Guru <-> Panel Admin
-- Jalankan SQL ini sekali saja di Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- 1. Tabel Akun, Pesanan & Profil Guru
create table if not exists public.siadmin_accounts (
  id text primary key,
  order_code text not null,
  teacher_name text not null,
  school_name text not null,
  school_level text default 'SMP / MTs',
  main_subject text default 'Matematika',
  email text not null,
  phone text not null,
  password text not null,
  package_id text default 'individu',
  package_name text default 'Paket Guru Individu',
  package_price text default 'Rp 99.000',
  payment_method text default '',
  notes text default '',
  status text not null default 'Menunggu Aktivasi',
  include_demo_data boolean default true,
  created_at text default '',
  updated_at timestamptz not null default now()
);

create index if not exists idx_siadmin_accounts_email on public.siadmin_accounts (lower(email));
create index if not exists idx_siadmin_accounts_order_code on public.siadmin_accounts (order_code);
create index if not exists idx_siadmin_accounts_updated_at on public.siadmin_accounts (updated_at desc);

-- 2. Tabel Konfigurasi Biaya, Paket, Rekening & WA Admin
create table if not exists public.siadmin_config (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- 3. Berikan hak akses tabel ke role anon & authenticated + aktifkan RLS
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.siadmin_accounts to anon, authenticated;
grant select, insert, update, delete on table public.siadmin_config to anon, authenticated;

alter table public.siadmin_accounts enable row level security;
alter table public.siadmin_config enable row level security;

drop policy if exists "siadmin_accounts_public_all" on public.siadmin_accounts;
create policy "siadmin_accounts_public_all"
  on public.siadmin_accounts
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "siadmin_config_public_all" on public.siadmin_config;
create policy "siadmin_config_public_all"
  on public.siadmin_config
  for all
  to anon, authenticated
  using (true)
  with check (true);
