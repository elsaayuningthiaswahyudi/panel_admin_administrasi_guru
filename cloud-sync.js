/* ============================================================================
   cloud-sync.js — Sinkronisasi Cloud 2 Arah via Supabase REST API (Zero-Build)
   Dipakai bersama oleh Panel Admin & Aplikasi Administrasi Guru agar sinkron
   real-time antar perangkat (HP Guru <-> Laptop Admin / Vercel / GitHub Pages).
   ============================================================================ */

(function (global) {
  const CLOUD_OVERRIDE_KEY = 'siadmin_cloud_settings_v1';

  // Kredensial proyek Supabase (otomatis menghubungkan semua HP Guru & Laptop Admin)
  const DEFAULT_CLOUD_CONFIG = {
    supabaseUrl: 'https://ocquqmnfewicbnqthdda.supabase.co',
    supabaseAnonKey: 'sb_publishable_Dp_J-bdj5HnK8JG9Sl0SxQ_r_Dgsmhm'
  };

  const SCHEMA_SQL = `-- Jalankan sekali di Supabase Dashboard -> SQL Editor -> Run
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

create table if not exists public.siadmin_config (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.siadmin_accounts to anon, authenticated;
grant select, insert, update, delete on table public.siadmin_config to anon, authenticated;

alter table public.siadmin_accounts enable row level security;
alter table public.siadmin_config enable row level security;

drop policy if exists "siadmin_accounts_public_all" on public.siadmin_accounts;
create policy "siadmin_accounts_public_all" on public.siadmin_accounts for all to anon, authenticated using (true) with check (true);

drop policy if exists "siadmin_config_public_all" on public.siadmin_config;
create policy "siadmin_config_public_all" on public.siadmin_config for all to anon, authenticated using (true) with check (true);`;

  let lastSyncError = '';
  let lastSyncOkAt = '';

  function normalizeUrl(url) {
    return String(url || '')
      .trim()
      .replace(/\/+$/, '')
      .replace(/\/rest\/v1$/i, '');
  }

  function getConfig() {
    let override = null;
    try {
      const raw = localStorage.getItem(CLOUD_OVERRIDE_KEY);
      if (raw) override = JSON.parse(raw);
    } catch (e) {}

    const base = global.SIADMIN_CLOUD_CONFIG || DEFAULT_CLOUD_CONFIG;
    const supabaseUrl = normalizeUrl(override?.supabaseUrl || base.supabaseUrl || '');
    const supabaseAnonKey = String(override?.supabaseAnonKey || base.supabaseAnonKey || '').trim();
    return { supabaseUrl, supabaseAnonKey };
  }

  function setOverrideConfig(supabaseUrl, supabaseAnonKey) {
    const cleanUrl = normalizeUrl(supabaseUrl);
    const cleanKey = String(supabaseAnonKey || '').trim();
    if (!cleanUrl && !cleanKey) {
      localStorage.removeItem(CLOUD_OVERRIDE_KEY);
    } else {
      localStorage.setItem(CLOUD_OVERRIDE_KEY, JSON.stringify({
        supabaseUrl: cleanUrl,
        supabaseAnonKey: cleanKey
      }));
    }
    lastSyncError = '';
  }

  function isConfigured() {
    const cfg = getConfig();
    return Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey);
  }

  function getHeaders(extra = {}) {
    const cfg = getConfig();
    const headers = {
      apikey: cfg.supabaseAnonKey,
      'Content-Type': 'application/json',
      ...extra
    };
    if (cfg.supabaseAnonKey && cfg.supabaseAnonKey.startsWith('eyJ')) {
      headers.Authorization = `Bearer ${cfg.supabaseAnonKey}`;
    }
    return headers;
  }

  function toDbRow(acc) {
    return {
      id: acc.id,
      order_code: acc.orderCode || '',
      teacher_name: acc.teacherName || '',
      school_name: acc.schoolName || '',
      school_level: acc.schoolLevel || 'SMP / MTs',
      main_subject: acc.mainSubject || 'Matematika',
      email: (acc.email || '').toLowerCase(),
      phone: acc.phone || '',
      password: acc.password || '',
      package_id: acc.packageId || 'individu',
      package_name: acc.packageName || 'Paket Guru Individu',
      package_price: acc.packagePrice || '',
      payment_method: acc.paymentMethod || '',
      notes: acc.notes || '',
      status: acc.status || 'Menunggu Aktivasi',
      include_demo_data: acc.includeDemoData !== false,
      created_at: acc.createdAt || '',
      updated_at: acc.updatedAt || new Date().toISOString()
    };
  }

  function fromDbRow(row) {
    return {
      id: row.id,
      orderCode: row.order_code,
      teacherName: row.teacher_name,
      schoolName: row.school_name,
      schoolLevel: row.school_level || 'SMP / MTs',
      mainSubject: row.main_subject || 'Matematika',
      email: row.email,
      phone: row.phone,
      password: row.password,
      packageId: row.package_id || 'individu',
      packageName: row.package_name || 'Paket Guru Individu',
      packagePrice: row.package_price || '',
      paymentMethod: row.payment_method || '',
      notes: row.notes || '',
      status: row.status || 'Menunggu Aktivasi',
      includeDemoData: row.include_demo_data !== false,
      createdAt: row.created_at || '',
      updatedAt: row.updated_at || ''
    };
  }

  async function request(path, options = {}) {
    const cfg = getConfig();
    if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
      throw new Error('Cloud Sync belum dikonfigurasi.');
    }
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${path}`, {
      ...options,
      headers: getHeaders(options.headers || {})
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      lastSyncError = `HTTP ${res.status}: ${errText.slice(0, 140)}`;
      throw new Error(lastSyncError);
    }
    lastSyncError = '';
    lastSyncOkAt = new Date().toISOString();
    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  async function fetchAllAccounts() {
    const rows = await request('siadmin_accounts?select=*&order=updated_at.desc');
    return Array.isArray(rows) ? rows.map(fromDbRow) : [];
  }

  async function upsertAccount(acc) {
    const row = toDbRow({ ...acc, updatedAt: new Date().toISOString() });
    const res = await request('siadmin_accounts?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(row)
    });
    return Array.isArray(res) && res[0] ? fromDbRow(res[0]) : acc;
  }

  async function upsertAccountsBatch(accounts) {
    if (!Array.isArray(accounts) || accounts.length === 0) return [];
    const rows = accounts.map(a => toDbRow({ ...a, updatedAt: a.updatedAt || new Date().toISOString() }));
    const res = await request('siadmin_accounts?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(rows)
    });
    return Array.isArray(res) ? res.map(fromDbRow) : accounts;
  }

  async function deleteAccount(accId) {
    await request(`siadmin_accounts?id=eq.${encodeURIComponent(accId)}`, {
      method: 'DELETE'
    });
    return true;
  }

  async function fetchPortalConfig() {
    const rows = await request('siadmin_config?id=eq.main&select=data,updated_at&limit=1');
    if (Array.isArray(rows) && rows[0] && rows[0].data) {
      return {
        ...rows[0].data,
        updatedAt: rows[0].updated_at || rows[0].data.updatedAt || new Date().toISOString()
      };
    }
    return null;
  }

  async function savePortalConfig(configData) {
    const now = new Date().toISOString();
    const payload = {
      id: 'main',
      data: { ...configData, updatedAt: now },
      updated_at: now
    };
    await request('siadmin_config?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(payload)
    });
    return payload.data;
  }

  async function testConnection() {
    if (!isConfigured()) {
      return { ok: false, message: 'URL atau Anon Key Supabase belum diisi.' };
    }
    try {
      await request('siadmin_accounts?select=id&limit=1');
      await request('siadmin_config?select=id&limit=1');
      return { ok: true, message: 'Terhubung ke Supabase! Kedua tabel sinkronisasi siap digunakan.' };
    } catch (err) {
      return {
        ok: false,
        message: `Gagal terhubung: ${err.message}. Pastikan URL, Anon Key, dan SQL tabel sudah dijalankan di Supabase.`
      };
    }
  }

  function getStatus() {
    return {
      configured: isConfigured(),
      lastSyncError,
      lastSyncOkAt
    };
  }

  global.SiAdminCloud = {
    SCHEMA_SQL,
    getConfig,
    setOverrideConfig,
    isConfigured,
    getStatus,
    testConnection,
    fetchAllAccounts,
    upsertAccount,
    upsertAccountsBatch,
    deleteAccount,
    fetchPortalConfig,
    savePortalConfig
  };
})(window);
