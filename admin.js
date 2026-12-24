/* ============================================================================
   admin.js — Panel Admin Terpisah untuk Aktivasi Pesanan, Biaya & Sinkronisasi
   ============================================================================ */

const PORTAL_STORAGE_KEY = 'siadmin_portal_accounts_v1';
const PORTAL_CONFIG_KEY = 'siadmin_portal_config_v1';
const ADMIN_CRED_KEY = 'siadmin_admin_credentials_v1';
const ADMIN_SESSION_KEY = 'siadmin_admin_logged_in_v1';
const SYNC_CHANNEL_NAME = 'siadmin_realtime_sync_v1';

const DEFAULT_ADMIN_CREDS = {
  username: 'admin',
  password: 'admin2026'
};

const syncChannel = typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel(SYNC_CHANNEL_NAME)
  : null;

let portalDb = null;
let portalConfig = null;
let activeAdminTab = 'orders'; // 'orders' | 'pricing'
let filterStatus = 'ALL'; // ALL | PENDING | ACTIVE
let searchQuery = '';
let lastKnownAccountsRaw = '';
let lastKnownConfigRaw = '';

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTodayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function normalizeWaNumber(phone) {
  if (!phone) return '';
  let digits = String(phone).replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) digits = '62' + digits.slice(1);
  else if (digits.startsWith('8')) digits = '62' + digits;
  return digits;
}

function formatWaDisplay(phone) {
  const n = normalizeWaNumber(phone);
  if (!n) return '-';
  if (n.startsWith('62') && n.length >= 10) {
    return '+' + n.slice(0, 2) + ' ' + n.slice(2, 5) + '-' + n.slice(5, 9) + '-' + n.slice(9);
  }
  return '+' + n;
}

function buildWaLink(phone, msg) {
  const n = normalizeWaNumber(phone);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(msg || '')}` : '';
}

function generateOrderCode() {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `SIA-${new Date().getFullYear()}-${rand}`;
}

function generateId(prefix = 'acc') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function isSameOriginSyncReady() {
  return window.location.protocol === 'http:' || window.location.protocol === 'https:';
}

function broadcastSync(type, detail = {}) {
  if (!syncChannel) return;
  try {
    syncChannel.postMessage({
      source: 'panel-admin',
      type,
      detail,
      ts: Date.now()
    });
  } catch (e) {}
}

/* Kredensial Admin */
function getAdminCreds() {
  try {
    const raw = localStorage.getItem(ADMIN_CRED_KEY);
    if (raw) return { ...DEFAULT_ADMIN_CREDS, ...JSON.parse(raw) };
  } catch (e) {}
  return { ...DEFAULT_ADMIN_CREDS };
}

function isAdminLoggedIn() {
  return sessionStorage.getItem(ADMIN_SESSION_KEY) === '1';
}

function setAdminLoggedIn(val) {
  if (val) sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
  else sessionStorage.removeItem(ADMIN_SESSION_KEY);
}

/* Konfigurasi Paket, Biaya & Pembayaran (Berbagi key dengan Aplikasi Utama Guru) */
function createDefaultPortalConfig() {
  return {
    adminWa: '6281234567890',
    consultUrl: 'aplikasiadministrasiguru-nine.vercel.app',
    trialNote: 'Guru maupun pihak sekolah dapat mencoba fitur aplikasi terlebih dahulu sebelum memilih paket berlangganan.',
    payment: {
      banks: [
        { id: 'bri', bank: 'Bank BRI', number: '356101021986505', holder: 'ELSA AYUNINGTHIAS WAHYUDI' },
        { id: 'bsi', bank: 'Bank BSI', number: '7380851638', holder: 'ELSA AYUNINGTHIAS WAHYUDI' }
      ],
      qris: {
        merchant: 'edutech',
        imagePath: 'assets/qris-edutech.png',
        downloadName: 'QRIS_edutech_SiAdmin_Guru.png'
      },
      bosNote: 'Tersedia dokumen pendukung pembayaran berupa kwitansi/invoice resmi untuk kebutuhan pelaporan Dana BOS.'
    },
    schoolFacilities: [
      {
        title: 'Kustomisasi Identitas Sekolah',
        desc: 'Kop surat, logo sekolah, dan nama Kepala Sekolah otomatis tampil pada setiap dokumen cetak.'
      },
      {
        title: 'Dashboard Monitoring',
        desc: 'Akses khusus bagi Kepala Sekolah atau Wakasek Kurikulum untuk melihat rekap kelengkapan administrasi guru.'
      },
      {
        title: 'Bantuan Setup Awal',
        desc: 'Gratis bantuan input data awal berupa daftar nama guru dan mata pelajaran.'
      },
      {
        title: 'Bimbingan Teknis (Bimtek)',
        desc: 'Termasuk sesi panduan penggunaan aplikasi bagi dewan guru.'
      },
      {
        title: 'Administrasi Pembayaran BOS',
        desc: 'Tersedia dokumen pendukung pembayaran berupa kwitansi/invoice resmi untuk kebutuhan pelaporan Dana BOS.'
      }
    ],
    packages: [
      {
        id: 'individu_bulanan',
        category: 'individu',
        name: 'Paket Bulanan',
        duration: '1 Bulan',
        price: 'Rp29.000',
        period: '/ bulan',
        badge: '1 Bulan',
        desc: 'Akses penuh seluruh fitur administrasi kelas. Cocok untuk uji coba atau kebutuhan mendesak (supervisi/akreditasi).',
        features: [
          'Akses penuh seluruh fitur administrasi kelas (HP & Laptop)',
          'Absensi harian, jurnal mengajar & rekap nilai otomatis',
          'Terhubung langsung ke WhatsApp Orang Tua',
          'Laporan belajar siap cetak PDF A4 & Export Excel (.xlsx)'
        ]
      },
      {
        id: 'individu_semester',
        category: 'individu',
        featured: true,
        name: 'Paket Semester',
        duration: '6 Bulan',
        price: 'Rp99.000',
        period: 'Setara ~Rp16.500/bln',
        badge: 'Paling Populer • Hemat ~43%',
        desc: 'Berlaku penuh untuk 1 semester ajaran (Ganjil/Genap). Gratis pembaruan fitur selama masa aktif.',
        features: [
          'Berlaku penuh untuk 1 semester ajaran (Ganjil/Genap)',
          'Akses penuh seluruh fitur administrasi kelas (HP & Laptop)',
          'Absensi, jurnal, rekap nilai, rapor PDF A4 & Excel 7 Sheet',
          'Gratis pembaruan fitur selama masa aktif'
        ]
      },
      {
        id: 'individu_tahunan',
        category: 'individu',
        name: 'Paket Tahunan',
        duration: '12 Bulan',
        price: 'Rp179.000',
        period: 'Setara ~Rp14.900/bln',
        badge: 'Hemat ~48%',
        desc: 'Berlaku untuk 2 semester penuh (1 tahun ajaran). Prioritas bantuan teknis dan gratis pembaruan fitur.',
        features: [
          'Berlaku untuk 2 semester penuh (1 tahun ajaran)',
          'Akses penuh seluruh fitur administrasi kelas (HP & Laptop)',
          'Prioritas bantuan teknis via WhatsApp',
          'Gratis pembaruan fitur selama masa aktif'
        ]
      },
      {
        id: 'sekolah_kecil_semester',
        category: 'sekolah',
        tier: 'Sekolah Kecil',
        billingCycle: 'semester',
        capacity: 'Hingga 20 Guru + 1 Admin / Kepsek',
        name: 'Sekolah Kecil — Per Semester',
        duration: 'Per Semester (6 Bulan)',
        price: 'Rp499.000',
        period: 'Hingga 20 Guru + 1 Admin / Kepsek',
        badge: 'Lisensi Sekolah • BOS',
        desc: 'Solusi terpusat bagi Kepala Sekolah dan Wakasek Kurikulum untuk hingga 20 guru selama 1 semester.',
        features: [
          'Kapasitas hingga 20 Guru + 1 Admin / Kepala Sekolah',
          'Kustomisasi Kop Surat, Logo & Identitas Sekolah',
          'Dashboard Monitoring kelengkapan administrasi guru',
          'Bantuan Setup Awal, Bimtek & Kwitansi/Invoice resmi Dana BOS'
        ]
      },
      {
        id: 'sekolah_kecil_tahunan',
        category: 'sekolah',
        tier: 'Sekolah Kecil',
        billingCycle: 'tahun',
        capacity: 'Hingga 20 Guru + 1 Admin / Kepsek',
        name: 'Sekolah Kecil — Per Tahun (Hemat)',
        duration: 'Per Tahun (12 Bulan)',
        price: 'Rp899.000',
        period: 'Hingga 20 Guru + 1 Admin / Kepsek',
        badge: 'Hemat Tahunan • BOS',
        desc: 'Lisensi tahunan hemat untuk sekolah kecil hingga 20 guru + 1 Admin/Kepsek selama 1 tahun ajaran penuh.',
        features: [
          'Kapasitas hingga 20 Guru + 1 Admin / Kepala Sekolah (1 Tahun)',
          'Kustomisasi Kop Surat, Logo & Identitas Sekolah',
          'Dashboard Monitoring kelengkapan administrasi guru',
          'Bantuan Setup Awal, Bimtek & Kwitansi/Invoice resmi Dana BOS'
        ]
      },
      {
        id: 'sekolah_menengah_semester',
        category: 'sekolah',
        tier: 'Sekolah Menengah',
        billingCycle: 'semester',
        capacity: 'Hingga 40 Guru + 2 Admin / Kepsek',
        name: 'Sekolah Menengah — Per Semester',
        duration: 'Per Semester (6 Bulan)',
        price: 'Rp899.000',
        period: 'Hingga 40 Guru + 2 Admin / Kepsek',
        badge: 'Lisensi Sekolah • BOS',
        desc: 'Solusi terpusat bagi sekolah menengah hingga 40 guru + 2 Admin/Kepsek selama 1 semester.',
        features: [
          'Kapasitas hingga 40 Guru + 2 Admin / Kepala Sekolah',
          'Kustomisasi Kop Surat, Logo & Identitas Sekolah',
          'Dashboard Monitoring untuk Kepsek & Wakasek Kurikulum',
          'Bantuan Setup Awal, Bimtek & Kwitansi/Invoice resmi Dana BOS'
        ]
      },
      {
        id: 'sekolah_menengah_tahunan',
        category: 'sekolah',
        tier: 'Sekolah Menengah',
        billingCycle: 'tahun',
        capacity: 'Hingga 40 Guru + 2 Admin / Kepsek',
        name: 'Sekolah Menengah — Per Tahun (Hemat)',
        duration: 'Per Tahun (12 Bulan)',
        price: 'Rp1.599.000',
        period: 'Hingga 40 Guru + 2 Admin / Kepsek',
        badge: 'Hemat Tahunan • BOS',
        desc: 'Lisensi tahunan hemat untuk sekolah menengah hingga 40 guru + 2 Admin/Kepsek selama 1 tahun ajaran.',
        features: [
          'Kapasitas hingga 40 Guru + 2 Admin / Kepala Sekolah (1 Tahun)',
          'Kustomisasi Kop Surat, Logo & Identitas Sekolah',
          'Dashboard Monitoring untuk Kepsek & Wakasek Kurikulum',
          'Bantuan Setup Awal, Bimtek & Kwitansi/Invoice resmi Dana BOS'
        ]
      },
      {
        id: 'sekolah_besar_semester',
        category: 'sekolah',
        tier: 'Sekolah Besar',
        billingCycle: 'semester',
        capacity: '> 40 Guru (Custom)',
        name: 'Sekolah Besar — Per Semester',
        duration: 'Per Semester (6 Bulan)',
        price: 'Mulai Rp1.399.000',
        period: '> 40 Guru (Custom)',
        badge: 'Custom Instansi • BOS',
        desc: 'Untuk sekolah besar (> 40 guru) atau yayasan dengan penyesuaian kapasitas dan fitur khusus per semester.',
        features: [
          'Kapasitas > 40 Guru (Custom) & Multi-Admin / Kepsek',
          'Kustomisasi Kop Surat, Logo & Identitas Sekolah',
          'Dashboard Monitoring kelengkapan administrasi seluruh guru',
          'Bantuan Setup Awal, Bimtek & Kwitansi/Invoice resmi Dana BOS'
        ]
      },
      {
        id: 'sekolah_besar_tahunan',
        category: 'sekolah',
        tier: 'Sekolah Besar',
        billingCycle: 'tahun',
        capacity: '> 40 Guru (Custom)',
        name: 'Sekolah Besar — Per Tahun (Hemat)',
        duration: 'Per Tahun (12 Bulan)',
        price: 'Mulai Rp2.499.000',
        period: '> 40 Guru (Custom)',
        badge: 'Custom Tahunan • BOS',
        desc: 'Lisensi tahunan hemat untuk sekolah besar (> 40 guru) / yayasan dengan dukungan penuh selama 1 tahun ajaran.',
        features: [
          'Kapasitas > 40 Guru (Custom) & Multi-Admin / Kepsek (1 Tahun)',
          'Kustomisasi Kop Surat, Logo & Identitas Sekolah',
          'Dashboard Monitoring kelengkapan administrasi seluruh guru',
          'Bantuan Setup Awal, Bimtek & Kwitansi/Invoice resmi Dana BOS'
        ]
      }
    ],
    updatedAt: new Date().toISOString()
  };
}

function loadPortalConfig() {
  try {
    const raw = localStorage.getItem(PORTAL_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.packages) && parsed.packages.length > 0) {
        const def = createDefaultPortalConfig();
        portalConfig = {
          adminWa: parsed.adminWa || def.adminWa,
          consultUrl: parsed.consultUrl || def.consultUrl,
          trialNote: parsed.trialNote || def.trialNote,
          payment: {
            banks: Array.isArray(parsed.payment?.banks) ? parsed.payment.banks : def.payment.banks,
            qris: { ...def.payment.qris, ...(parsed.payment?.qris || {}) },
            bosNote: parsed.payment?.bosNote || def.payment.bosNote
          },
          schoolFacilities: Array.isArray(parsed.schoolFacilities) && parsed.schoolFacilities.length > 0
            ? parsed.schoolFacilities
            : def.schoolFacilities,
          packages: parsed.packages,
          updatedAt: parsed.updatedAt || def.updatedAt
        };
        lastKnownConfigRaw = raw;
        return portalConfig;
      }
    }
  } catch (e) {
    console.warn('Gagal membaca portalConfig:', e);
  }
  portalConfig = createDefaultPortalConfig();
  savePortalConfig(false);
  return portalConfig;
}

function savePortalConfig(notify = true) {
  portalConfig.updatedAt = new Date().toISOString();
  const raw = JSON.stringify(portalConfig);
  localStorage.setItem(PORTAL_CONFIG_KEY, raw);
  lastKnownConfigRaw = raw;
  if (notify) {
    broadcastSync('config_updated', { updatedAt: portalConfig.updatedAt });
    pushConfigToCloud();
  }
}

function isCloudConfigured() {
  return Boolean(window.SiAdminCloud && window.SiAdminCloud.isConfigured());
}

async function pushConfigToCloud() {
  if (!isCloudConfigured()) return;
  try {
    await window.SiAdminCloud.savePortalConfig(portalConfig);
  } catch (err) {
    console.warn('Gagal kirim konfigurasi ke cloud:', err);
    showToast(`Cloud Sync: gagal kirim biaya ke server (${err.message}).`, 'error');
  }
}

async function pushAccountToCloud(acc) {
  if (!isCloudConfigured() || !acc) return;
  try {
    await window.SiAdminCloud.upsertAccount(acc);
  } catch (err) {
    console.warn('Gagal kirim akun ke cloud:', err);
    showToast(`Cloud Sync: gagal simpan akun ke server (${err.message}).`, 'error');
  }
}

async function deleteAccountFromCloud(accId) {
  if (!isCloudConfigured() || !accId) return;
  try {
    await window.SiAdminCloud.deleteAccount(accId);
  } catch (err) {
    console.warn('Gagal hapus akun di cloud:', err);
    showToast(`Cloud Sync: gagal hapus di server (${err.message}).`, 'error');
  }
}

let cloudSyncBusy = false;
async function syncAdminFromCloud(silent = true) {
  if (!isCloudConfigured() || cloudSyncBusy) return false;
  cloudSyncBusy = true;
  try {
    const [cloudAccounts, cloudConfig] = await Promise.all([
      window.SiAdminCloud.fetchAllAccounts(),
      window.SiAdminCloud.fetchPortalConfig()
    ]);

    let changed = false;
    const prevIds = new Set((portalDb?.accounts || []).map(a => a.id));
    const prevRawAcc = lastKnownAccountsRaw;
    const prevRawCfg = lastKnownConfigRaw;

    if (Array.isArray(cloudAccounts) && cloudAccounts.length > 0) {
      portalDb = {
        accounts: cloudAccounts,
        orders: cloudAccounts.map(a => ({
          orderCode: a.orderCode,
          teacherName: a.teacherName,
          schoolName: a.schoolName,
          schoolLevel: a.schoolLevel,
          email: a.email,
          phone: a.phone,
          packageName: a.packageName,
          packagePrice: a.packagePrice,
          paymentMethod: a.paymentMethod,
          notes: a.notes,
          status: a.status === 'Aktif' ? 'Aktif & Terverifikasi' : a.status,
          createdAt: a.createdAt
        }))
      };
      const newRawAcc = JSON.stringify(portalDb);
      if (newRawAcc !== prevRawAcc) {
        localStorage.setItem(PORTAL_STORAGE_KEY, newRawAcc);
        lastKnownAccountsRaw = newRawAcc;
        changed = true;
        const newOnes = cloudAccounts.filter(a => !prevIds.has(a.id));
        if (newOnes.length > 0 && prevIds.size > 0) {
          showToast(`Pesanan baru masuk dari ${newOnes[0].teacherName} (${newOnes[0].orderCode})!`, 'success');
        }
      }
    }

    if (cloudConfig && Array.isArray(cloudConfig.packages) && cloudConfig.packages.length > 0) {
      const def = createDefaultPortalConfig();
      const mergedCfg = {
        adminWa: cloudConfig.adminWa || def.adminWa,
        consultUrl: cloudConfig.consultUrl || def.consultUrl,
        trialNote: cloudConfig.trialNote || def.trialNote,
        payment: {
          banks: Array.isArray(cloudConfig.payment?.banks) ? cloudConfig.payment.banks : def.payment.banks,
          qris: { ...def.payment.qris, ...(cloudConfig.payment?.qris || {}) },
          bosNote: cloudConfig.payment?.bosNote || def.payment.bosNote
        },
        schoolFacilities: Array.isArray(cloudConfig.schoolFacilities) && cloudConfig.schoolFacilities.length > 0
          ? cloudConfig.schoolFacilities
          : def.schoolFacilities,
        packages: cloudConfig.packages,
        updatedAt: cloudConfig.updatedAt || def.updatedAt
      };
      const newRawCfg = JSON.stringify(mergedCfg);
      if (newRawCfg !== prevRawCfg) {
        portalConfig = mergedCfg;
        localStorage.setItem(PORTAL_CONFIG_KEY, newRawCfg);
        lastKnownConfigRaw = newRawCfg;
        changed = true;
      }
    }

    const modalOpen = !document.getElementById('modal-overlay')?.classList.contains('hidden');
    if (changed && isAdminLoggedIn() && !modalOpen) {
      renderApp();
    } else if (!silent) {
      showToast('Data berhasil disinkronkan dari Cloud Supabase.', 'success');
      if (isAdminLoggedIn() && !modalOpen) renderApp();
    }
    return true;
  } catch (err) {
    console.warn('Cloud sync error:', err);
    if (!silent) {
      showToast(`Gagal sinkron Cloud: ${err.message}`, 'error');
    }
    return false;
  } finally {
    cloudSyncBusy = false;
  }
}

/* Database Pesanan & Akun (Berbagi key yang sama dengan Aplikasi Utama Guru) */
function createDefaultPortalDb() {
  return {
    accounts: [
      {
        id: 'acc_demo',
        orderCode: 'GURU-2026',
        teacherName: 'Ibu Siti Rahmawati, S.Pd.',
        schoolName: 'SMP Negeri 1 Harapan Nusantara',
        schoolLevel: 'SMP / MTs',
        mainSubject: 'Matematika',
        email: 'guru@siadmin.id',
        phone: '081234567890',
        password: '123456',
        packageId: 'individu',
        packageName: 'Paket Guru Individu',
        packagePrice: 'Rp 99.000',
        paymentMethod: 'Akun Demo',
        status: 'Aktif',
        includeDemoData: true,
        createdAt: getTodayISO()
      }
    ],
    orders: [
      {
        orderCode: 'GURU-2026',
        teacherName: 'Ibu Siti Rahmawati, S.Pd.',
        schoolName: 'SMP Negeri 1 Harapan Nusantara',
        schoolLevel: 'SMP / MTs',
        email: 'guru@siadmin.id',
        phone: '081234567890',
        packageName: 'Paket Guru Individu',
        packagePrice: 'Rp 99.000',
        paymentMethod: 'Akun Demo',
        status: 'Aktif & Terverifikasi',
        createdAt: getTodayISO()
      }
    ]
  };
}

function loadPortalDb() {
  try {
    const raw = localStorage.getItem(PORTAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.accounts)) {
        portalDb = parsed;
        lastKnownAccountsRaw = raw;
        return portalDb;
      }
    }
  } catch (e) {
    console.warn(e);
  }
  portalDb = createDefaultPortalDb();
  savePortalDb(false);
  return portalDb;
}

function savePortalDb(notify = true) {
  const raw = JSON.stringify(portalDb);
  localStorage.setItem(PORTAL_STORAGE_KEY, raw);
  lastKnownAccountsRaw = raw;
  if (notify) {
    broadcastSync('accounts_updated', { count: portalDb.accounts.length });
  }
}

function getPaymentMethodOptions() {
  const cfg = portalConfig || loadPortalConfig();
  const opts = (cfg.payment?.banks || []).map(b => `Transfer ${b.bank} (${b.number})`);
  if (cfg.payment?.qris?.merchant) {
    opts.push(`Scan QRIS (${cfg.payment.qris.merchant})`);
  }
  opts.push('Pembayaran Dana BOS (Kwitansi / Invoice Resmi)');
  return opts.length > 0 ? opts : ['Transfer Bank / QRIS'];
}

function resolveAccountPrice(acc) {
  if (acc.packagePrice) return acc.packagePrice;
  const cfg = portalConfig || loadPortalConfig();
  const pkg = cfg.packages.find(p => p.id === acc.packageId || p.name === acc.packageName);
  return pkg ? pkg.price : '-';
}

/* UI Helpers */
function showToast(msg, type = 'info') {
  const c = document.getElementById('toast-container');
  if (!c) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  c.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function openModal({ title, bodyHtml, footerHtml }) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  document.getElementById('modal-footer').innerHTML = footerHtml || '';
  document.getElementById('modal-overlay').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
}

function handleModalBackdrop(e) {
  if (e.target && e.target.id === 'modal-overlay') closeModal();
}

function switchAdminTab(tab) {
  activeAdminTab = tab;
  renderApp();
}

/* Render Utama */
function renderApp() {
  const root = document.getElementById('admin-root');
  if (!root) return;

  if (!isAdminLoggedIn()) {
    root.innerHTML = `
      <div class="login-page">
        <div class="login-card">
          <div class="login-head">
            <span class="badge badge-indigo">Panel Admin Terpisah</span>
            <h1>Admin SiAdmin Guru</h1>
            <p>Verifikasi pembayaran BRI / BSI / QRIS, kelola biaya paket, dan aktifkan akun guru secara real-time.</p>
          </div>
          <div class="login-body">
            <form class="stack" style="gap:14px;" onsubmit="handleAdminLogin(event)">
              <div class="form-group">
                <label class="form-label" for="adm-user">Username Admin</label>
                <input id="adm-user" class="input" required placeholder="admin" autofocus />
              </div>
              <div class="form-group">
                <label class="form-label" for="adm-pass">Kata Sandi Admin</label>
                <input id="adm-pass" type="password" class="input" required placeholder="Masukkan kata sandi" />
              </div>
              <div id="adm-login-err" class="alert alert-danger hidden"></div>
              <button type="submit" class="btn btn-primary btn-block">Masuk ke Panel Admin</button>
            </form>
          </div>
        </div>
      </div>
    `;
    return;
  }

  loadPortalDb();
  loadPortalConfig();

  const accounts = portalDb.accounts || [];
  const pendingCount = accounts.filter(a => a.status !== 'Aktif').length;
  const activeCount = accounts.filter(a => a.status === 'Aktif').length;
  const realOrdersCount = accounts.filter(a => a.id !== 'acc_demo').length;
  const syncReady = isSameOriginSyncReady();
  const cloudReady = isCloudConfigured();

  root.innerHTML = `
    <header class="admin-navbar">
      <div class="container nav-inner">
        <div class="brand">
          <div class="brand-icon">A</div>
          <div>
            <div class="brand-title">Panel Admin — SiAdmin Guru</div>
            <div class="brand-sub">Aktivasi Pembeli, Kelola Biaya Paket &amp; Sinkronisasi 2 Arah</div>
          </div>
        </div>
        <div class="row">
          <button class="sync-pill ${cloudReady || syncReady ? 'live' : 'warn'}" style="cursor:pointer;" onclick="openCloudSyncModal()" title="Klik untuk atur sinkronisasi online antar perangkat (Supabase)">
            <span class="sync-dot"></span>
            ${cloudReady ? 'Cloud Online Aktif (Antar Perangkat)' : (syncReady ? 'Sinkron Lokal Aktif • Atur Cloud' : 'Belum Sinkron • Atur Cloud')}
          </button>
          <a href="../aplikasi-administrasi-guru/" target="_blank" rel="noopener" class="btn btn-light btn-sm" style="text-decoration:none;">↗ Buka Aplikasi Guru</a>
          <button class="btn btn-light btn-sm" onclick="refreshFromStorage()">↻ Segarkan</button>
          <button class="btn btn-light btn-sm" onclick="openAdminSettingsModal()">⚙ Sandi Admin</button>
          <button class="btn btn-danger-soft btn-sm" onclick="handleAdminLogout()">Keluar</button>
        </div>
      </div>
    </header>

    <main class="main-content">
      <div class="container stack">
        ${cloudReady ? `
          <div class="alert alert-success">
            <strong>Sinkronisasi Cloud Online Aktif (Supabase):</strong> Pesanan &amp; pembaruan profil guru dari HP/laptop manapun <strong>otomatis masuk ke Panel Admin</strong>, dan setiap aktivasi/perbaikan biaya/profil dari Admin <strong>langsung tampil di Aplikasi Guru</strong>.
          </div>
        ` : (syncReady ? `
          <div class="alert alert-info" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
            <div>
              <strong>Mode Sinkron Lokal Aktif:</strong> Sudah sinkron otomatis di browser ini. Untuk sinkron <strong>online antar perangkat berbeda (HP Guru ↔ Laptop Admin / Vercel / GitHub Pages)</strong>, klik tombol <strong>Atur Cloud Sync</strong>.
            </div>
            <button class="btn btn-primary btn-xs" onclick="openCloudSyncModal()">☁️ Atur Cloud Sync (Gratis)</button>
          </div>
        ` : `
          <div class="alert alert-warning" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
            <div>
              <strong>Perhatian — Agar Sinkron Otomatis:</strong> Sambungkan <strong>Cloud Sync (Supabase)</strong> agar sinkron online antar perangkat, atau jalankan server lokal (<code>cd ~/Downloads &amp;&amp; python3 -m http.server 8788</code>).
            </div>
            <button class="btn btn-primary btn-xs" onclick="openCloudSyncModal()">☁️ Atur Cloud Sync</button>
          </div>
        `)}

        <!-- Tab Switcher -->
        <div class="admin-tabs">
          <button class="admin-tab ${activeAdminTab === 'orders' ? 'active' : ''}" onclick="switchAdminTab('orders')">
            Pesanan &amp; Aktivasi Pembeli
            ${pendingCount > 0 ? `<span class="badge badge-warning">${pendingCount} Baru</span>` : `<span class="badge badge-neutral">${accounts.length}</span>`}
          </button>
          <button class="admin-tab ${activeAdminTab === 'pricing' ? 'active' : ''}" onclick="switchAdminTab('pricing')">
            Kelola Biaya, Paket &amp; Pembayaran
            <span class="badge ${activeAdminTab === 'pricing' ? 'badge-neutral' : 'badge-indigo'}">${portalConfig.packages.length} Paket</span>
          </button>
        </div>

        ${activeAdminTab === 'orders'
          ? renderOrdersTab(accounts, pendingCount, activeCount, realOrdersCount)
          : renderPricingTab()}
      </div>
    </main>
  `;
}

/* ============================================================================
   TAB 1: PESANAN & AKTIVASI PEMBELI
   ============================================================================ */
function renderOrdersTab(accounts, pendingCount, activeCount, realOrdersCount) {
  const q = searchQuery.toLowerCase().trim();
  const filtered = accounts.filter(a => {
    if (filterStatus === 'PENDING' && a.status === 'Aktif') return false;
    if (filterStatus === 'ACTIVE' && a.status !== 'Aktif') return false;
    if (q) {
      const hay = `${a.orderCode} ${a.teacherName} ${a.schoolName} ${a.email} ${a.phone} ${a.packageName} ${a.packagePrice || ''} ${a.paymentMethod}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return `
    <!-- KPI -->
    <div class="grid-4">
      <div class="stat-card">
        <div class="stat-label">Menunggu Aktivasi</div>
        <div class="stat-value" style="color:var(--warning);">${pendingCount}</div>
        <div class="stat-desc">Perlu verifikasi transfer / QRIS</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Akun Aktif</div>
        <div class="stat-value" style="color:var(--success);">${activeCount}</div>
        <div class="stat-desc">Sudah bisa masuk aplikasi guru</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Total Pesanan Guru</div>
        <div class="stat-value">${realOrdersCount}</div>
        <div class="stat-desc">Di luar akun demo bawaan</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Total Akun Terdaftar</div>
        <div class="stat-value">${accounts.length}</div>
        <div class="stat-desc">Semua status</div>
      </div>
    </div>

    <!-- Tabel Pesanan -->
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Daftar Pesanan &amp; Akun Guru</h2>
          <p class="card-subtitle">Menampilkan ${filtered.length} dari ${accounts.length} akun • Pembaruan masuk otomatis dari Aplikasi Guru</p>
        </div>
        <div class="row">
          <button class="btn btn-outline btn-sm" onclick="exportBackupJson()">Backup JSON</button>
          <button class="btn btn-outline btn-sm" onclick="document.getElementById('import-json-input').click()">Import JSON</button>
          <input id="import-json-input" type="file" accept=".json" style="display:none;" onchange="importBackupJson(event)" />
          <button class="btn btn-excel btn-sm" onclick="exportOrdersExcel()">Export Excel (.xlsx)</button>
          <button class="btn btn-primary btn-sm" onclick="openAddManualAccountModal()">+ Tambah Akun Guru</button>
        </div>
      </div>

      <div class="card-body">
        <div class="row-between" style="margin-bottom:14px;">
          <div class="row" style="flex:1;min-width:220px;">
            <input class="input input-sm" style="max-width:340px;" placeholder="Cari nama guru, sekolah, kode pesanan, email, WA..." value="${escapeHtml(searchQuery)}" oninput="searchQuery=this.value; renderApp();" />
            <select class="select select-sm" style="width:auto;" onchange="filterStatus=this.value; renderApp();">
              <option value="ALL" ${filterStatus === 'ALL' ? 'selected' : ''}>Semua Status</option>
              <option value="PENDING" ${filterStatus === 'PENDING' ? 'selected' : ''}>Menunggu Aktivasi</option>
              <option value="ACTIVE" ${filterStatus === 'ACTIVE' ? 'selected' : ''}>Sudah Aktif</option>
            </select>
          </div>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Kode &amp; Tanggal</th>
                <th>Nama Guru &amp; Sekolah</th>
                <th>Email &amp; WhatsApp</th>
                <th>Paket, Biaya &amp; Pembayaran</th>
                <th>Status</th>
                <th class="text-right">Aksi Admin</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0 ? `
                <tr><td colspan="6" style="text-align:center;padding:30px;color:var(--text-light);">Tidak ada data pesanan yang cocok.</td></tr>
              ` : filtered.map(acc => {
                const isActive = acc.status === 'Aktif';
                const isDemo = acc.id === 'acc_demo';
                const priceText = resolveAccountPrice(acc);
                return `
                  <tr>
                    <td>
                      <code class="code-pill">${escapeHtml(acc.orderCode)}</code>
                      <div class="text-muted" style="font-size:11.5px;margin-top:3px;">${escapeHtml(acc.createdAt || '-')}</div>
                    </td>
                    <td>
                      <div class="font-bold">${escapeHtml(acc.teacherName)} ${isDemo ? '<span class="badge badge-neutral">Demo</span>' : ''}</div>
                      <div class="text-muted" style="font-size:12px;">${escapeHtml(acc.schoolName)} • ${escapeHtml(acc.schoolLevel || '-')}</div>
                      ${acc.notes ? `<div class="text-muted" style="font-size:11.5px;font-style:italic;">Catatan: ${escapeHtml(acc.notes)}</div>` : ''}
                    </td>
                    <td style="font-size:12.5px;">
                      <div>${escapeHtml(acc.email)}</div>
                      <div class="font-mono text-muted">${escapeHtml(formatWaDisplay(acc.phone))}</div>
                    </td>
                    <td style="font-size:12.5px;">
                      <div class="font-bold">${escapeHtml(acc.packageName || '-')} <span style="color:var(--primary);">(${escapeHtml(priceText)})</span></div>
                      <div class="text-muted">${escapeHtml(acc.paymentMethod || '-')}</div>
                    </td>
                    <td>
                      <span class="badge ${isActive ? 'badge-success' : 'badge-warning'}">${escapeHtml(acc.status)}</span>
                    </td>
                    <td class="text-right" style="white-space:nowrap;">
                      ${isActive ? `
                        ${!isDemo ? `<button class="btn btn-outline btn-xs" onclick="setAccountStatus('${acc.id}', 'Menunggu Aktivasi')">Nonaktifkan</button>` : ''}
                        <button class="btn btn-wa-soft btn-xs" onclick="notifyTeacherActiveWa('${acc.id}')">Kirim WA Aktif</button>
                      ` : `
                        <button class="btn btn-primary btn-xs" onclick="setAccountStatus('${acc.id}', 'Aktif')">✓ Aktifkan Akun</button>
                      `}
                      ${!isDemo ? `<button class="btn btn-outline btn-xs" onclick="openEditAccountModal('${acc.id}')">Edit</button>` : ''}
                      ${!isDemo ? `<button class="btn btn-danger-soft btn-xs" onclick="deleteAccount('${acc.id}')">Hapus</button>` : ''}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

/* ============================================================================
   TAB 2: KELOLA BIAYA, PAKET & PEMBAYARAN (SINKRON LANGSUNG KE APLIKASI GURU)
   ============================================================================ */
function renderPackageAdminCard(pkg, totalCount) {
  return `
    <div class="pkg-admin-card">
      <div class="row-between">
        <span class="badge ${pkg.featured ? 'badge-success' : (pkg.category === 'sekolah' ? 'badge-indigo' : 'badge-neutral')}">${escapeHtml(pkg.badge || 'Paket')}</span>
        <div class="row" style="gap:4px;">
          <button class="btn btn-outline btn-xs" onclick="openPackageModal('${escapeHtml(pkg.id)}')">Edit Detail</button>
          ${totalCount > 1 ? `<button class="btn btn-danger-soft btn-xs" onclick="deletePackage('${escapeHtml(pkg.id)}')">Hapus</button>` : ''}
        </div>
      </div>
      <div>
        <div class="font-bold" style="font-size:15px;">${escapeHtml(pkg.name)}</div>
        ${pkg.duration ? `<div class="text-muted" style="font-size:11.5px;font-weight:600;">Durasi: ${escapeHtml(pkg.duration)}</div>` : ''}
        <div class="pkg-admin-price">${escapeHtml(pkg.price)}</div>
        <div class="text-muted" style="font-size:12px;">${escapeHtml(pkg.period)}</div>
      </div>
      <p class="text-muted" style="margin:0;font-size:12.5px;">${escapeHtml(pkg.desc)}</p>
      <ul class="pkg-feature-list">
        ${(pkg.features || []).map(f => `<li>${escapeHtml(f)}</li>`).join('')}
      </ul>
      <form class="quick-price-row" onsubmit="quickUpdatePackagePrice(event, '${escapeHtml(pkg.id)}')">
        <input id="qp-${escapeHtml(pkg.id)}" class="input input-sm" value="${escapeHtml(pkg.price)}" placeholder="Misal: Rp99.000" required />
        <button type="submit" class="btn btn-primary btn-sm">Simpan Biaya</button>
      </form>
    </div>
  `;
}

function renderPricingTab() {
  const packages = portalConfig.packages || [];
  const individuPkgs = packages.filter(p => (p.category || 'individu') === 'individu');
  const sekolahPkgs = packages.filter(p => p.category === 'sekolah');
  const banks = portalConfig.payment?.banks || [];
  const qris = portalConfig.payment?.qris || { merchant: 'edutech' };

  return `
    <!-- 1. Paket Guru Individu (Lisensi Personal) -->
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">1. Paket Guru Individu (Lisensi Personal)</h2>
          <p class="card-subtitle">Ubah biaya atau rincian di sini — perubahan langsung tampil otomatis di halaman Daftar Harga &amp; Pesan Aplikasi Guru.</p>
        </div>
        <div class="row">
          <button class="btn btn-outline btn-sm" onclick="confirmResetConfigDefault()">Reset Default</button>
          <button class="btn btn-primary btn-sm" onclick="openPackageModal()">+ Tambah Paket Baru</button>
        </div>
      </div>
      <div class="card-body">
        <div class="grid-3">
          ${individuPkgs.map(pkg => renderPackageAdminCard(pkg, packages.length)).join('')}
        </div>
      </div>
    </div>

    <!-- 2. Paket Sekolah (Lisensi Instansi / Dana BOS) -->
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">2. Paket Sekolah (Lisensi Instansi / Dana BOS)</h2>
          <p class="card-subtitle">Kategori Sekolah Kecil, Menengah, dan Besar — Per Semester maupun Per Tahun (Hemat) + Fasilitas Khusus &amp; Kwitansi BOS.</p>
        </div>
      </div>
      <div class="card-body">
        ${sekolahPkgs.length === 0 ? `
          <div class="text-muted" style="text-align:center;padding:20px;">Belum ada paket sekolah. Klik "+ Tambah Paket Baru" untuk menambah.</div>
        ` : `
          <div class="grid-3">
            ${sekolahPkgs.map(pkg => renderPackageAdminCard(pkg, packages.length)).join('')}
          </div>
        `}
      </div>
    </div>

    <!-- Pengaturan Rekening Pembayaran & WA Admin -->
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Rekening Bank Tujuan</h2>
            <p class="card-subtitle">Tampil otomatis di halaman Pesan Aplikasi Guru (termasuk dukungan pembayaran Dana BOS)</p>
          </div>
          <button class="btn btn-primary btn-sm" onclick="openBankModal()">+ Tambah Rekening</button>
        </div>
        <div class="card-body stack" style="gap:10px;">
          ${banks.length === 0 ? `
            <div class="text-muted" style="text-align:center;padding:16px;">Belum ada rekening bank.</div>
          ` : banks.map(b => `
            <div class="bank-admin-item">
              <div>
                <div class="font-bold">${escapeHtml(b.bank)} — <span class="font-mono">${escapeHtml(b.number)}</span></div>
                <div class="text-muted" style="font-size:12px;">a.n. ${escapeHtml(b.holder)}</div>
              </div>
              <div class="row" style="gap:6px;">
                <button class="btn btn-outline btn-xs" onclick="openBankModal('${escapeHtml(b.id)}')">Edit</button>
                <button class="btn btn-danger-soft btn-xs" onclick="deleteBank('${escapeHtml(b.id)}')">Hapus</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">QRIS, Coba Gratis &amp; Nomor WhatsApp Admin</h2>
            <p class="card-subtitle">Digunakan saat guru/sekolah menekan "Konfirmasi via WA Admin"</p>
          </div>
        </div>
        <div class="card-body">
          <form class="stack" style="gap:12px;" onsubmit="savePaymentGeneralSettings(event)">
            <div class="form-group">
              <label class="form-label" for="cfg-admin-wa">Nomor WhatsApp Admin Penerima Pesanan *</label>
              <input id="cfg-admin-wa" class="input" required value="${escapeHtml(portalConfig.adminWa || '')}" placeholder="Contoh: 081234567890 atau 6281234567890" />
              <span class="text-muted" style="font-size:11.5px;">Format tersimpan: ${escapeHtml(formatWaDisplay(portalConfig.adminWa))}</span>
            </div>
            <div class="form-group">
              <label class="form-label" for="cfg-qris-merchant">Nama Merchant QRIS *</label>
              <input id="cfg-qris-merchant" class="input" required value="${escapeHtml(qris.merchant || 'edutech')}" placeholder="Contoh: edutech" />
            </div>
            <div class="form-group">
              <label class="form-label" for="cfg-bos-note">Keterangan Pembayaran Dana BOS</label>
              <input id="cfg-bos-note" class="input" value="${escapeHtml(portalConfig.payment?.bosNote || '')}" placeholder="Tersedia kwitansi/invoice resmi untuk pelaporan Dana BOS." />
            </div>
            <div>
              <button type="submit" class="btn btn-primary">Simpan &amp; Terapkan ke Aplikasi Guru</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;
}

/* Handler Pengelolaan Biaya, Paket & Pembayaran */
function quickUpdatePackagePrice(e, pkgId) {
  e.preventDefault();
  loadPortalConfig();
  const input = document.getElementById(`qp-${pkgId}`);
  if (!input) return;
  const newPrice = input.value.trim();
  if (!newPrice) return;
  const pkg = portalConfig.packages.find(p => p.id === pkgId);
  if (!pkg) return;
  pkg.price = newPrice;
  savePortalConfig(true);
  showToast(`Biaya "${pkg.name}" diubah menjadi ${newPrice} dan langsung tampil di Aplikasi Guru!`, 'success');
  renderApp();
}

function openPackageModal(pkgId = null) {
  loadPortalConfig();
  const pkg = pkgId ? portalConfig.packages.find(p => p.id === pkgId) : null;
  const isEdit = Boolean(pkg);

  openModal({
    title: isEdit ? `Edit Paket — ${pkg.name}` : 'Tambah Paket Baru',
    bodyHtml: `
      <form id="pkg-form" class="form-grid" onsubmit="savePackageForm(event, '${isEdit ? escapeHtml(pkg.id) : ''}')">
        <div class="form-group">
          <label class="form-label">Kategori Paket *</label>
          <select id="pkg-category" class="select">
            <option value="individu" ${(!pkg || (pkg.category || 'individu') === 'individu') ? 'selected' : ''}>1. Paket Guru Individu (Personal)</option>
            <option value="sekolah" ${(pkg && pkg.category === 'sekolah') ? 'selected' : ''}>2. Paket Sekolah (Instansi / BOS)</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Durasi / Siklus *</label>
          <input id="pkg-duration" class="input" required value="${escapeHtml(pkg ? (pkg.duration || '') : '6 Bulan')}" placeholder="Contoh: 6 Bulan / Per Semester" />
        </div>
        <div class="form-group full">
          <label class="form-label">Nama Paket *</label>
          <input id="pkg-name" class="input" required value="${escapeHtml(pkg ? pkg.name : '')}" placeholder="Contoh: Paket Semester / Sekolah Kecil — Per Semester" />
        </div>
        <div class="form-group">
          <label class="form-label">Biaya / Harga *</label>
          <input id="pkg-price" class="input" required value="${escapeHtml(pkg ? pkg.price : 'Rp99.000')}" placeholder="Contoh: Rp99.000" />
        </div>
        <div class="form-group">
          <label class="form-label">Label / Badge</label>
          <input id="pkg-badge" class="input" value="${escapeHtml(pkg ? pkg.badge : 'Paket Pilihan')}" placeholder="Contoh: Paling Populer • Hemat ~43%" />
        </div>
        <div class="form-group full">
          <label class="form-label">Keterangan Periode / Kapasitas Akun *</label>
          <input id="pkg-period" class="input" required value="${escapeHtml(pkg ? pkg.period : 'Setara ~Rp16.500/bln')}" placeholder="Contoh: Setara ~Rp16.500/bln atau Hingga 20 Guru + 1 Admin / Kepsek" />
        </div>
        <div class="form-group full">
          <label class="form-label">Deskripsi Singkat</label>
          <textarea id="pkg-desc" class="textarea" rows="2" placeholder="Penjelasan singkat paket...">${escapeHtml(pkg ? pkg.desc : '')}</textarea>
        </div>
        <div class="form-group full">
          <label class="form-label">Daftar Fitur (1 fitur per baris)</label>
          <textarea id="pkg-features" class="textarea" rows="5" placeholder="Absensi Harian & Rekap Bulanan otomatis&#10;Terhubung langsung ke WhatsApp Orang Tua">${escapeHtml(pkg ? (pkg.features || []).join('\n') : '')}</textarea>
        </div>
      </form>
    `,
    footerHtml: `
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button type="submit" form="pkg-form" class="btn btn-primary">Simpan &amp; Sinkronkan</button>
    `
  });
}

function savePackageForm(e, pkgId) {
  e.preventDefault();
  loadPortalConfig();
  const category = document.getElementById('pkg-category').value || 'individu';
  const duration = document.getElementById('pkg-duration').value.trim();
  const name = document.getElementById('pkg-name').value.trim();
  const price = document.getElementById('pkg-price').value.trim();
  const badge = document.getElementById('pkg-badge').value.trim() || 'Paket';
  const period = document.getElementById('pkg-period').value.trim();
  const desc = document.getElementById('pkg-desc').value.trim();
  const features = document.getElementById('pkg-features').value
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean);

  if (pkgId) {
    const pkg = portalConfig.packages.find(p => p.id === pkgId);
    if (pkg) {
      pkg.category = category;
      pkg.duration = duration;
      pkg.name = name;
      pkg.price = price;
      pkg.badge = badge;
      pkg.period = period;
      if (category === 'sekolah' && !pkg.capacity) pkg.capacity = period;
      pkg.desc = desc;
      pkg.features = features;
    }
  } else {
    portalConfig.packages.push({
      id: generateId('pkg'),
      category,
      duration,
      capacity: category === 'sekolah' ? period : undefined,
      name,
      price,
      badge,
      period,
      desc,
      features
    });
  }

  savePortalConfig(true);
  closeModal();
  showToast(`Perubahan paket "${name}" (${price}) langsung diterapkan ke Aplikasi Guru!`, 'success');
  renderApp();
}

function deletePackage(pkgId) {
  loadPortalConfig();
  if (portalConfig.packages.length <= 1) {
    showToast('Minimal harus ada 1 paket aktif.', 'error');
    return;
  }
  const pkg = portalConfig.packages.find(p => p.id === pkgId);
  if (!pkg) return;
  openModal({
    title: 'Hapus Paket',
    bodyHtml: `<p style="margin:0;color:var(--text-muted);">Yakin ingin menghapus paket <strong>${escapeHtml(pkg.name)}</strong> (${escapeHtml(pkg.price)})? Perubahan langsung berlaku di Aplikasi Guru.</p>`,
    footerHtml: `
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button class="btn btn-danger" onclick="confirmDeletePackage('${escapeHtml(pkg.id)}')">Hapus Paket</button>
    `
  });
}

function confirmDeletePackage(pkgId) {
  loadPortalConfig();
  portalConfig.packages = portalConfig.packages.filter(p => p.id !== pkgId);
  savePortalConfig(true);
  closeModal();
  showToast('Paket dihapus dan langsung disinkronkan ke Aplikasi Guru.', 'info');
  renderApp();
}

function openBankModal(bankId = null) {
  loadPortalConfig();
  const bank = bankId ? (portalConfig.payment?.banks || []).find(b => b.id === bankId) : null;
  const isEdit = Boolean(bank);

  openModal({
    title: isEdit ? `Edit Rekening — ${bank.bank}` : 'Tambah Rekening Bank',
    bodyHtml: `
      <form id="bank-form" class="stack" style="gap:12px;" onsubmit="saveBankForm(event, '${isEdit ? escapeHtml(bank.id) : ''}')">
        <div class="form-group">
          <label class="form-label">Nama Bank *</label>
          <input id="b-name" class="input" required value="${escapeHtml(bank ? bank.bank : '')}" placeholder="Contoh: Bank BRI / Bank Mandiri" />
        </div>
        <div class="form-group">
          <label class="form-label">Nomor Rekening *</label>
          <input id="b-number" class="input" required value="${escapeHtml(bank ? bank.number : '')}" placeholder="Contoh: 356101021986505" />
        </div>
        <div class="form-group">
          <label class="form-label">Atas Nama (Pemilik Rekening) *</label>
          <input id="b-holder" class="input" required value="${escapeHtml(bank ? bank.holder : '')}" placeholder="Nama pemilik rekening" />
        </div>
      </form>
    `,
    footerHtml: `
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button type="submit" form="bank-form" class="btn btn-primary">Simpan &amp; Sinkronkan</button>
    `
  });
}

function saveBankForm(e, bankId) {
  e.preventDefault();
  loadPortalConfig();
  const bankName = document.getElementById('b-name').value.trim();
  const number = document.getElementById('b-number').value.trim();
  const holder = document.getElementById('b-holder').value.trim();

  portalConfig.payment = portalConfig.payment || { banks: [], qris: {} };
  portalConfig.payment.banks = portalConfig.payment.banks || [];

  if (bankId) {
    const b = portalConfig.payment.banks.find(x => x.id === bankId);
    if (b) {
      b.bank = bankName;
      b.number = number;
      b.holder = holder;
    }
  } else {
    portalConfig.payment.banks.push({
      id: generateId('bank'),
      bank: bankName,
      number,
      holder
    });
  }

  savePortalConfig(true);
  closeModal();
  showToast(`Rekening ${bankName} berhasil disimpan & langsung tampil di Aplikasi Guru!`, 'success');
  renderApp();
}

function deleteBank(bankId) {
  loadPortalConfig();
  portalConfig.payment.banks = (portalConfig.payment?.banks || []).filter(b => b.id !== bankId);
  savePortalConfig(true);
  showToast('Rekening bank dihapus & disinkronkan.', 'info');
  renderApp();
}

function savePaymentGeneralSettings(e) {
  e.preventDefault();
  loadPortalConfig();
  const rawWa = document.getElementById('cfg-admin-wa').value.trim();
  const normWa = normalizeWaNumber(rawWa) || rawWa;
  const merchant = document.getElementById('cfg-qris-merchant').value.trim() || 'edutech';
  const bosNote = document.getElementById('cfg-bos-note')?.value.trim() || createDefaultPortalConfig().payment.bosNote;

  portalConfig.adminWa = normWa;
  portalConfig.payment = portalConfig.payment || createDefaultPortalConfig().payment;
  portalConfig.payment.bosNote = bosNote;
  portalConfig.payment.qris = {
    ...createDefaultPortalConfig().payment.qris,
    ...(portalConfig.payment.qris || {}),
    merchant
  };

  savePortalConfig(true);
  showToast('Pengaturan WA Admin, QRIS & Dana BOS berhasil diterapkan ke Aplikasi Guru!', 'success');
  renderApp();
}

function confirmResetConfigDefault() {
  openModal({
    title: 'Reset Biaya & Paket ke Default',
    bodyHtml: `<p style="margin:0;color:var(--text-muted);">Kembalikan seluruh daftar paket, biaya, rekening bank, dan pengaturan QRIS ke bawaan awal?</p>`,
    footerHtml: `
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button class="btn btn-danger" onclick="resetConfigDefault()">Ya, Reset Default</button>
    `
  });
}

function resetConfigDefault() {
  portalConfig = createDefaultPortalConfig();
  savePortalConfig(true);
  closeModal();
  showToast('Biaya, paket & pembayaran dikembalikan ke pengaturan default.', 'info');
  renderApp();
}

/* Auth Handlers */
function handleAdminLogin(e) {
  e.preventDefault();
  const u = document.getElementById('adm-user').value.trim();
  const p = document.getElementById('adm-pass').value;
  const creds = getAdminCreds();
  const errEl = document.getElementById('adm-login-err');

  if (u === creds.username && p === creds.password) {
    setAdminLoggedIn(true);
    showToast('Selamat datang di Panel Admin!', 'success');
    renderApp();
    if (isCloudConfigured()) syncAdminFromCloud(true);
  } else {
    errEl.textContent = 'Username atau kata sandi admin tidak sesuai.';
    errEl.classList.remove('hidden');
  }
}

function handleAdminLogout() {
  setAdminLoggedIn(false);
  showToast('Anda keluar dari Panel Admin.', 'info');
  renderApp();
}

function refreshFromStorage() {
  loadPortalDb();
  loadPortalConfig();
  if (isCloudConfigured()) {
    syncAdminFromCloud(false);
  } else {
    showToast('Data pesanan & biaya berhasil disegarkan.', 'info');
    renderApp();
  }
}

/* Aksi Aktivasi & Kelola Akun */
function setAccountStatus(accId, newStatus) {
  loadPortalDb();
  const acc = portalDb.accounts.find(a => a.id === accId);
  if (!acc) return;
  acc.status = newStatus;
  acc.updatedAt = new Date().toISOString();
  const ord = (portalDb.orders || []).find(o => o.orderCode === acc.orderCode);
  if (ord) ord.status = newStatus === 'Aktif' ? 'Aktif & Terverifikasi' : 'Menunggu Aktivasi';
  savePortalDb(true);
  pushAccountToCloud(acc);
  showToast(
    newStatus === 'Aktif'
      ? `Akun ${acc.teacherName} (${acc.orderCode}) DIAKTIFKAN & langsung bisa login di Aplikasi Guru!`
      : `Akun ${acc.teacherName} dinonaktifkan.`,
    newStatus === 'Aktif' ? 'success' : 'info'
  );
  renderApp();
}

function notifyTeacherActiveWa(accId) {
  const acc = portalDb.accounts.find(a => a.id === accId);
  if (!acc || !normalizeWaNumber(acc.phone)) {
    showToast('Nomor WA guru tidak valid.', 'error');
    return;
  }
  const msg = `Assalamu'alaikum / Selamat pagi *${acc.teacherName}*,\n\nTerima kasih telah memesan aplikasi *SiAdmin Guru*. Pembayaran Anda telah kami verifikasi dan akun Anda kini berstatus *AKTIF*.\n\nDetail Login Anda:\n• Kode Akses: *${acc.orderCode}*\n• Email: ${acc.email}\n• Sekolah: ${acc.schoolName}\n\nSilakan buka portal SiAdmin Guru lalu klik menu *Masuk* menggunakan Email atau Kode Akses beserta Kata Sandi yang telah dibuat.\n\nSelamat menggunakan!`;
  window.open(buildWaLink(acc.phone, msg), '_blank', 'noopener,noreferrer');
  showToast(`Membuka WhatsApp ${acc.teacherName}...`, 'success');
}

function deleteAccount(accId) {
  const acc = portalDb.accounts.find(a => a.id === accId);
  if (!acc || acc.id === 'acc_demo') return;
  openModal({
    title: 'Hapus Akun & Pesanan',
    bodyHtml: `<p style="margin:0;color:var(--text-muted);">Yakin ingin menghapus pesanan milik <strong>${escapeHtml(acc.teacherName)}</strong> (<code>${escapeHtml(acc.orderCode)}</code>)?</p>`,
    footerHtml: `
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button class="btn btn-danger" onclick="confirmDeleteAccount('${acc.id}')">Hapus Permanen</button>
    `
  });
}

function confirmDeleteAccount(accId) {
  loadPortalDb();
  const acc = portalDb.accounts.find(a => a.id === accId);
  portalDb.accounts = portalDb.accounts.filter(a => a.id !== accId);
  if (acc && portalDb.orders) {
    portalDb.orders = portalDb.orders.filter(o => o.orderCode !== acc.orderCode);
  }
  savePortalDb(true);
  deleteAccountFromCloud(accId);
  closeModal();
  showToast('Akun & pesanan dihapus.', 'info');
  renderApp();
}

function openAddManualAccountModal() {
  loadPortalConfig();
  const pkgs = portalConfig.packages || [];
  const payOpts = getPaymentMethodOptions();

  openModal({
    title: 'Tambah Akun Guru Secara Manual',
    bodyHtml: `
      <form id="manual-acc-form" class="form-grid" onsubmit="saveManualAccount(event)">
        <div class="form-group">
          <label class="form-label">Nama Lengkap Guru *</label>
          <input id="m-name" class="input" required placeholder="Bpk. / Ibu ..." />
        </div>
        <div class="form-group">
          <label class="form-label">Nama Sekolah *</label>
          <input id="m-school" class="input" required placeholder="SDN / SMPN / SMAN ..." />
        </div>
        <div class="form-group">
          <label class="form-label">Email Login *</label>
          <input id="m-email" type="email" class="input" required placeholder="guru@sekolah.sch.id" />
        </div>
        <div class="form-group">
          <label class="form-label">Nomor WhatsApp *</label>
          <input id="m-phone" class="input" required placeholder="081234567890" />
        </div>
        <div class="form-group">
          <label class="form-label">Kata Sandi Login *</label>
          <input id="m-pass" class="input" required value="123456" />
        </div>
        <div class="form-group">
          <label class="form-label">Paket &amp; Biaya</label>
          <select id="m-pkg" class="select">
            ${pkgs.map(p => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} — ${escapeHtml(p.price)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Metode Pembayaran</label>
          <select id="m-pay" class="select">
            ${payOpts.map(opt => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Status Awal</label>
          <select id="m-status" class="select">
            <option value="Aktif">Langsung Aktif</option>
            <option value="Menunggu Aktivasi">Menunggu Aktivasi</option>
          </select>
        </div>
      </form>
    `,
    footerHtml: `
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button type="submit" form="manual-acc-form" class="btn btn-primary">Simpan Akun</button>
    `
  });
}

function saveManualAccount(e) {
  e.preventDefault();
  loadPortalDb();
  loadPortalConfig();
  const email = document.getElementById('m-email').value.trim().toLowerCase();
  if (portalDb.accounts.some(a => a.email.toLowerCase() === email)) {
    showToast('Email tersebut sudah terdaftar.', 'error');
    return;
  }
  const pkgId = document.getElementById('m-pkg').value;
  const pkg = portalConfig.packages.find(p => p.id === pkgId) || portalConfig.packages[0];
  const orderCode = generateOrderCode();
  const status = document.getElementById('m-status').value;
  const acc = {
    id: generateId('acc'),
    orderCode,
    teacherName: document.getElementById('m-name').value.trim(),
    schoolName: document.getElementById('m-school').value.trim(),
    schoolLevel: 'Umum',
    mainSubject: 'Matematika',
    email,
    phone: document.getElementById('m-phone').value.trim(),
    password: document.getElementById('m-pass').value,
    packageId: pkg ? pkg.id : 'individu',
    packageName: pkg ? pkg.name : 'Paket Guru Individu',
    packagePrice: pkg ? pkg.price : '-',
    paymentMethod: document.getElementById('m-pay').value,
    status,
    includeDemoData: false,
    createdAt: getTodayISO()
  };
  portalDb.accounts.unshift(acc);
  portalDb.orders = portalDb.orders || [];
  portalDb.orders.unshift({ ...acc });
  savePortalDb(true);
  pushAccountToCloud(acc);
  closeModal();
  showToast(`Akun ${acc.teacherName} (${orderCode}) ditambahkan & langsung sinkron.`, 'success');
  renderApp();
}

function openEditAccountModal(accId) {
  const acc = portalDb.accounts.find(a => a.id === accId);
  if (!acc) return;
  openModal({
    title: `Edit Akun & Profil Guru — ${acc.teacherName}`,
    bodyHtml: `
      <form id="edit-acc-form" class="form-grid" onsubmit="saveEditAccount(event, '${acc.id}')">
        <div class="form-group">
          <label class="form-label">Nama Guru</label>
          <input id="e-name" class="input" required value="${escapeHtml(acc.teacherName)}" />
        </div>
        <div class="form-group">
          <label class="form-label">Nama Sekolah</label>
          <input id="e-school" class="input" required value="${escapeHtml(acc.schoolName)}" />
        </div>
        <div class="form-group">
          <label class="form-label">Jenjang Pendidikan</label>
          <input id="e-level" class="input" value="${escapeHtml(acc.schoolLevel || 'SMP / MTs')}" placeholder="SD / MI, SMP / MTs, SMA / MA..." />
        </div>
        <div class="form-group">
          <label class="form-label">Mata Pelajaran / Wali Kelas</label>
          <input id="e-subject" class="input" value="${escapeHtml(acc.mainSubject || 'Matematika')}" />
        </div>
        <div class="form-group">
          <label class="form-label">Email</label>
          <input id="e-email" type="email" class="input" required value="${escapeHtml(acc.email)}" />
        </div>
        <div class="form-group">
          <label class="form-label">No. WA</label>
          <input id="e-phone" class="input" required value="${escapeHtml(acc.phone)}" />
        </div>
        <div class="form-group">
          <label class="form-label">Biaya Pesanan</label>
          <input id="e-price" class="input" value="${escapeHtml(resolveAccountPrice(acc))}" />
        </div>
        <div class="form-group">
          <label class="form-label">Reset / Ubah Kata Sandi</label>
          <input id="e-pass" class="input" required value="${escapeHtml(acc.password)}" />
        </div>
      </form>
    `,
    footerHtml: `
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button type="submit" form="edit-acc-form" class="btn btn-primary">Simpan &amp; Terapkan ke Aplikasi Guru</button>
    `
  });
}

function saveEditAccount(e, accId) {
  e.preventDefault();
  loadPortalDb();
  const acc = portalDb.accounts.find(a => a.id === accId);
  if (!acc) return;
  acc.teacherName = document.getElementById('e-name').value.trim();
  acc.schoolName = document.getElementById('e-school').value.trim();
  acc.schoolLevel = document.getElementById('e-level').value.trim() || acc.schoolLevel || 'SMP / MTs';
  acc.mainSubject = document.getElementById('e-subject').value.trim() || acc.mainSubject || 'Matematika';
  acc.email = document.getElementById('e-email').value.trim().toLowerCase();
  acc.phone = document.getElementById('e-phone').value.trim();
  acc.packagePrice = document.getElementById('e-price').value.trim();
  acc.password = document.getElementById('e-pass').value;
  acc.updatedAt = new Date().toISOString();
  const ord = (portalDb.orders || []).find(o => o.orderCode === acc.orderCode);
  if (ord) {
    ord.teacherName = acc.teacherName;
    ord.schoolName = acc.schoolName;
    ord.schoolLevel = acc.schoolLevel;
    ord.email = acc.email;
    ord.phone = acc.phone;
    ord.packagePrice = acc.packagePrice;
  }
  savePortalDb(true);
  pushAccountToCloud(acc);
  closeModal();
  showToast('Perbaikan profil & akun guru langsung diterapkan ke Aplikasi Guru!', 'success');
  renderApp();
}

function openAdminSettingsModal() {
  const creds = getAdminCreds();
  openModal({
    title: 'Pengaturan Login Admin',
    bodyHtml: `
      <form id="adm-settings-form" class="stack" style="gap:12px;" onsubmit="saveAdminSettings(event)">
        <div class="form-group">
          <label class="form-label">Username Admin</label>
          <input id="set-adm-user" class="input" required value="${escapeHtml(creds.username)}" />
        </div>
        <div class="form-group">
          <label class="form-label">Kata Sandi Admin Baru</label>
          <input id="set-adm-pass" type="password" minlength="4" class="input" required value="${escapeHtml(creds.password)}" />
        </div>
      </form>
    `,
    footerHtml: `
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button type="submit" form="adm-settings-form" class="btn btn-primary">Simpan</button>
    `
  });
}

function saveAdminSettings(e) {
  e.preventDefault();
  const username = document.getElementById('set-adm-user').value.trim();
  const password = document.getElementById('set-adm-pass').value;
  localStorage.setItem(ADMIN_CRED_KEY, JSON.stringify({ username, password }));
  closeModal();
  showToast('Kredensial Admin berhasil diperbarui.', 'success');
}

/* Export Excel & Backup JSON */
function exportOrdersExcel() {
  if (typeof XLSX === 'undefined') {
    showToast('Pustaka Excel tidak ditemukan.', 'error');
    return;
  }
  loadPortalDb();
  loadPortalConfig();
  const aoa = [
    ['DAFTAR PESANAN & AKUN GURU — SIADMIN GURU'],
    ['Diekspor pada', getTodayISO()],
    [],
    ['Kode Pesanan', 'Tanggal', 'Nama Guru', 'Sekolah', 'Jenjang', 'Email', 'Nomor WA', 'Paket', 'Biaya', 'Metode Pembayaran', 'Status', 'Catatan'],
    ...portalDb.accounts.map(a => [
      a.orderCode, a.createdAt || '', a.teacherName, a.schoolName, a.schoolLevel || '',
      a.email, normalizeWaNumber(a.phone) || a.phone || '', a.packageName || '', resolveAccountPrice(a), a.paymentMethod || '', a.status, a.notes || ''
    ])
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = aoa[3].map(() => ({ wch: 20 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pesanan Guru');
  XLSX.writeFile(wb, `Daftar_Pesanan_SiAdmin_${getTodayISO()}.xlsx`);
  showToast('Daftar pesanan diekspor ke Excel!', 'success');
}

function exportBackupJson() {
  loadPortalDb();
  loadPortalConfig();
  const payload = {
    ...portalDb,
    config: portalConfig
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Backup_SiAdmin_Admin_${getTodayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Backup JSON (pesanan & biaya) diunduh.', 'success');
}

function importBackupJson(e) {
  const file = e.target?.files?.[0];
  if (!file) return;
  const r = new FileReader();
  r.onload = ev => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (!parsed || !Array.isArray(parsed.accounts)) throw new Error('Invalid');
      portalDb = {
        accounts: parsed.accounts,
        orders: Array.isArray(parsed.orders) ? parsed.orders : []
      };
      savePortalDb(true);
      if (isCloudConfigured()) {
        window.SiAdminCloud.upsertAccountsBatch(portalDb.accounts).catch(() => {});
      }
      if (parsed.config && Array.isArray(parsed.config.packages)) {
        portalConfig = parsed.config;
        savePortalConfig(true);
      }
      showToast('Data pesanan & konfigurasi berhasil diimpor!', 'success');
      renderApp();
    } catch (err) {
      showToast('File JSON tidak valid.', 'error');
    } finally {
      e.target.value = '';
    }
  };
  r.readAsText(file);
}

/* Sinkronisasi real-time antar tab (storage event + BroadcastChannel + focus) */
function checkForExternalUpdates(sourceMsg = '') {
  if (!isAdminLoggedIn()) return;
  const modalOpen = !document.getElementById('modal-overlay')?.classList.contains('hidden');
  const rawAcc = localStorage.getItem(PORTAL_STORAGE_KEY) || '';
  const rawCfg = localStorage.getItem(PORTAL_CONFIG_KEY) || '';
  const accChanged = rawAcc && rawAcc !== lastKnownAccountsRaw;
  const cfgChanged = rawCfg && rawCfg !== lastKnownConfigRaw;

  if (!accChanged && !cfgChanged) return;

  const prevIds = new Set((portalDb?.accounts || []).map(a => a.id));
  if (accChanged) loadPortalDb();
  if (cfgChanged) loadPortalConfig();

  if (accChanged) {
    const newOnes = (portalDb.accounts || []).filter(a => !prevIds.has(a.id));
    if (newOnes.length > 0) {
      showToast(`Pesanan baru masuk dari ${newOnes[0].teacherName} (${newOnes[0].orderCode})!`, 'success');
    } else if (sourceMsg) {
      showToast(sourceMsg, 'info');
    }
  }

  if (!modalOpen) {
    renderApp();
  }
}

window.addEventListener('storage', e => {
  if (e.key === PORTAL_STORAGE_KEY || e.key === PORTAL_CONFIG_KEY) {
    checkForExternalUpdates('Ada pembaruan data pesanan!');
  }
});

if (syncChannel) {
  syncChannel.onmessage = ev => {
    if (ev.data && ev.data.source === 'aplikasi-guru') {
      checkForExternalUpdates('Pesanan baru diterima dari Aplikasi Guru!');
    }
  };
}

/* Modal Pengaturan Cloud Sync (Supabase Online Antar Perangkat) */
function openCloudSyncModal() {
  const cfg = window.SiAdminCloud ? window.SiAdminCloud.getConfig() : { supabaseUrl: '', supabaseAnonKey: '' };
  const sql = window.SiAdminCloud ? window.SiAdminCloud.SCHEMA_SQL : '';
  openModal({
    title: 'Sinkronisasi Cloud Online (Supabase)',
    bodyHtml: `
      <div class="stack" style="gap:14px;">
        <div class="alert alert-info" style="font-size:12.5px;">
          Hubungkan ke proyek <strong>Supabase gratis</strong> agar pesanan guru dari HP/laptop manapun otomatis masuk ke Panel Admin, dan perbaikan/aktivasi Admin langsung tampil di Aplikasi Guru secara online.
        </div>
        <form id="cloud-sync-form" class="stack" style="gap:10px;" onsubmit="saveCloudSyncSettings(event)">
          <div class="form-group">
            <label class="form-label">Supabase Project URL *</label>
            <input id="cs-url" class="input" placeholder="https://xxxxxxxxxxxx.supabase.co" value="${escapeHtml(cfg.supabaseUrl)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Supabase Anon / Publishable Key *</label>
            <input id="cs-key" class="input" placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..." value="${escapeHtml(cfg.supabaseAnonKey)}" />
          </div>
          <div id="cs-test-result" class="alert hidden"></div>
          <div class="row">
            <button type="submit" class="btn btn-primary btn-sm">Simpan &amp; Tes Koneksi</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="pushAllLocalToCloud()">↑ Unggah Data Lokal ke Cloud</button>
          </div>
        </form>
        <div class="form-group">
          <div class="row-between">
            <label class="form-label">SQL Setup Tabel (Jalankan sekali di Supabase SQL Editor)</label>
            <button type="button" class="btn btn-outline btn-xs" onclick="copyCloudSchemaSql()">Salin SQL</button>
          </div>
          <textarea id="cs-sql" class="textarea font-mono" rows="6" readonly style="font-size:11.5px;background:#f8fafc;">${escapeHtml(sql)}</textarea>
        </div>
      </div>
    `,
    footerHtml: `
      <button class="btn btn-outline" onclick="closeModal()">Tutup</button>
    `
  });
}

async function saveCloudSyncSettings(e) {
  e.preventDefault();
  if (!window.SiAdminCloud) return;
  const url = document.getElementById('cs-url').value.trim();
  const key = document.getElementById('cs-key').value.trim();
  const resBox = document.getElementById('cs-test-result');

  window.SiAdminCloud.setOverrideConfig(url, key);
  if (!url && !key) {
    resBox.className = 'alert alert-info';
    resBox.textContent = 'Pengaturan Cloud di browser ini dikosongkan (kembali ke mode default/lokal).';
    renderApp();
    return;
  }

  resBox.className = 'alert alert-info';
  resBox.textContent = 'Menguji koneksi ke Supabase...';

  const result = await window.SiAdminCloud.testConnection();
  resBox.className = `alert ${result.ok ? 'alert-success' : 'alert-danger'}`;
  resBox.textContent = result.message;

  if (result.ok) {
    showToast('Cloud Sync Supabase aktif!', 'success');
    await syncAdminFromCloud(true);
    renderApp();
  }
}

async function pushAllLocalToCloud() {
  if (!isCloudConfigured()) {
    showToast('Simpan URL & Anon Key Supabase terlebih dahulu.', 'error');
    return;
  }
  loadPortalDb();
  loadPortalConfig();
  try {
    await window.SiAdminCloud.savePortalConfig(portalConfig);
    await window.SiAdminCloud.upsertAccountsBatch(portalDb.accounts || []);
    showToast('Seluruh akun guru & biaya paket berhasil diunggah ke Cloud Supabase!', 'success');
  } catch (err) {
    showToast(`Gagal mengunggah ke Cloud: ${err.message}`, 'error');
  }
}

function copyCloudSchemaSql() {
  const el = document.getElementById('cs-sql');
  if (!el) return;
  const text = el.value;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast('SQL Supabase disalin!', 'success'));
  } else {
    el.select();
    document.execCommand('copy');
    showToast('SQL Supabase disalin!', 'success');
  }
}

window.addEventListener('focus', () => {
  checkForExternalUpdates();
  if (isAdminLoggedIn() && isCloudConfigured()) {
    syncAdminFromCloud(true);
  }
});

// Polling ringan setiap 2 detik lokal & setiap 5 detik Cloud saat tab aktif
setInterval(() => {
  if (!document.hidden && isAdminLoggedIn()) {
    checkForExternalUpdates();
  }
}, 2000);

setInterval(() => {
  if (!document.hidden && isAdminLoggedIn() && isCloudConfigured()) {
    syncAdminFromCloud(true);
  }
}, 5000);

document.addEventListener('DOMContentLoaded', () => {
  loadPortalConfig();
  loadPortalDb();
  renderApp();
  if (isAdminLoggedIn() && isCloudConfigured()) {
    syncAdminFromCloud(true);
  }
});
