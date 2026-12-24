/* ============================================================================
   admin.js — Panel Admin Terpisah untuk Aktivasi Pesanan & Akun SiAdmin Guru
   ============================================================================ */

const PORTAL_STORAGE_KEY = 'siadmin_portal_accounts_v1';
const ADMIN_CRED_KEY = 'siadmin_admin_credentials_v1';
const ADMIN_SESSION_KEY = 'siadmin_admin_logged_in_v1';

const DEFAULT_ADMIN_CREDS = {
  username: 'admin',
  password: 'admin2026'
};

let portalDb = null;
let filterStatus = 'ALL'; // ALL | PENDING | ACTIVE
let searchQuery = '';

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
        return portalDb;
      }
    }
  } catch (e) {
    console.warn(e);
  }
  portalDb = createDefaultPortalDb();
  savePortalDb();
  return portalDb;
}

function savePortalDb() {
  localStorage.setItem(PORTAL_STORAGE_KEY, JSON.stringify(portalDb));
}

/* UI Helpers */
function showToast(msg, type = 'info') {
  const c = document.getElementById('toast-container');
  if (!c) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  c.appendChild(el);
  setTimeout(() => el.remove(), 3200);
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
            <p>Verifikasi pembayaran BRI / BSI / QRIS dan aktifkan akun guru yang memesan aplikasi.</p>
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
  const accounts = portalDb.accounts || [];
  const pendingCount = accounts.filter(a => a.status !== 'Aktif').length;
  const activeCount = accounts.filter(a => a.status === 'Aktif').length;
  const realOrdersCount = accounts.filter(a => a.id !== 'acc_demo').length;

  const q = searchQuery.toLowerCase().trim();
  const filtered = accounts.filter(a => {
    if (filterStatus === 'PENDING' && a.status === 'Aktif') return false;
    if (filterStatus === 'ACTIVE' && a.status !== 'Aktif') return false;
    if (q) {
      const hay = `${a.orderCode} ${a.teacherName} ${a.schoolName} ${a.email} ${a.phone} ${a.packageName} ${a.paymentMethod}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  root.innerHTML = `
    <header class="admin-navbar">
      <div class="container nav-inner">
        <div class="brand">
          <div class="brand-icon">A</div>
          <div>
            <div class="brand-title">Panel Admin — SiAdmin Guru</div>
            <div class="brand-sub">Verifikasi Pembayaran &amp; Aktivasi Akun Pemesan</div>
          </div>
        </div>
        <div class="row">
          <button class="btn btn-light btn-sm" onclick="refreshFromStorage()">↻ Segarkan Pesanan</button>
          <button class="btn btn-light btn-sm" onclick="openAdminSettingsModal()">⚙ Sandi Admin</button>
          <button class="btn btn-danger-soft btn-sm" onclick="handleAdminLogout()">Keluar</button>
        </div>
      </div>
    </header>

    <main class="main-content">
      <div class="container stack">
        <div class="alert alert-info">
          <strong>Info Sinkronisasi:</strong> Jalankan folder induk melalui server lokal agar pesanan dari <code>aplikasi-administrasi-guru</code> langsung masuk ke sini secara otomatis. Anda juga dapat menambah akun guru manual, mengekspor ke Excel, atau backup/restore JSON.
        </div>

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
              <p class="card-subtitle">Menampilkan ${filtered.length} dari ${accounts.length} akun</p>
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
                <input class="input input-sm" style="max-width:320px;" placeholder="Cari nama guru, sekolah, kode pesanan, email, WA..." value="${escapeHtml(searchQuery)}" oninput="searchQuery=this.value; renderApp();" />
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
                    <th>Paket &amp; Pembayaran</th>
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
                          <div class="font-bold">${escapeHtml(acc.packageName || '-')}</div>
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
      </div>
    </main>
  `;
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
  showToast('Daftar pesanan berhasil disegarkan.', 'info');
  renderApp();
}

/* Aksi Aktivasi & Kelola Akun */
function setAccountStatus(accId, newStatus) {
  loadPortalDb();
  const acc = portalDb.accounts.find(a => a.id === accId);
  if (!acc) return;
  acc.status = newStatus;
  const ord = (portalDb.orders || []).find(o => o.orderCode === acc.orderCode);
  if (ord) ord.status = newStatus === 'Aktif' ? 'Aktif & Terverifikasi' : 'Menunggu Aktivasi';
  savePortalDb();
  showToast(
    newStatus === 'Aktif'
      ? `Akun ${acc.teacherName} (${acc.orderCode}) berhasil DIAKTIFKAN!`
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
  savePortalDb();
  closeModal();
  showToast('Akun & pesanan dihapus.', 'info');
  renderApp();
}

function openAddManualAccountModal() {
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
          <label class="form-label">Paket</label>
          <select id="m-pkg" class="select">
            <option value="Paket Guru Individu">Paket Guru Individu</option>
            <option value="Paket Sekolah (Multi-Guru)">Paket Sekolah (Multi-Guru)</option>
            <option value="Paket Custom / Yayasan">Paket Custom / Yayasan</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Metode Pembayaran</label>
          <select id="m-pay" class="select">
            <option value="Transfer Bank BRI (356101021986505)">Transfer Bank BRI (356101021986505)</option>
            <option value="Transfer Bank BSI (7380851638)">Transfer Bank BSI (7380851638)</option>
            <option value="Scan QRIS (edutech)">Scan QRIS (edutech)</option>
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
  const email = document.getElementById('m-email').value.trim().toLowerCase();
  if (portalDb.accounts.some(a => a.email.toLowerCase() === email)) {
    showToast('Email tersebut sudah terdaftar.', 'error');
    return;
  }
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
    packageName: document.getElementById('m-pkg').value,
    paymentMethod: document.getElementById('m-pay').value,
    status,
    includeDemoData: false,
    createdAt: getTodayISO()
  };
  portalDb.accounts.unshift(acc);
  portalDb.orders = portalDb.orders || [];
  portalDb.orders.unshift({ ...acc });
  savePortalDb();
  closeModal();
  showToast(`Akun ${acc.teacherName} (${orderCode}) ditambahkan.`, 'success');
  renderApp();
}

function openEditAccountModal(accId) {
  const acc = portalDb.accounts.find(a => a.id === accId);
  if (!acc) return;
  openModal({
    title: `Edit Akun — ${acc.teacherName}`,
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
          <label class="form-label">Email</label>
          <input id="e-email" type="email" class="input" required value="${escapeHtml(acc.email)}" />
        </div>
        <div class="form-group">
          <label class="form-label">No. WA</label>
          <input id="e-phone" class="input" required value="${escapeHtml(acc.phone)}" />
        </div>
        <div class="form-group full">
          <label class="form-label">Reset / Ubah Kata Sandi</label>
          <input id="e-pass" class="input" required value="${escapeHtml(acc.password)}" />
        </div>
      </form>
    `,
    footerHtml: `
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button type="submit" form="edit-acc-form" class="btn btn-primary">Simpan Perubahan</button>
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
  acc.email = document.getElementById('e-email').value.trim().toLowerCase();
  acc.phone = document.getElementById('e-phone').value.trim();
  acc.password = document.getElementById('e-pass').value;
  savePortalDb();
  closeModal();
  showToast('Data akun diperbarui.', 'success');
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
  const aoa = [
    ['DAFTAR PESANAN & AKUN GURU — SIADMIN GURU'],
    ['Diekspor pada', getTodayISO()],
    [],
    ['Kode Pesanan', 'Tanggal', 'Nama Guru', 'Sekolah', 'Jenjang', 'Email', 'Nomor WA', 'Paket', 'Metode Pembayaran', 'Status', 'Catatan'],
    ...portalDb.accounts.map(a => [
      a.orderCode, a.createdAt || '', a.teacherName, a.schoolName, a.schoolLevel || '',
      a.email, normalizeWaNumber(a.phone) || a.phone || '', a.packageName || '', a.paymentMethod || '', a.status, a.notes || ''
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
  const blob = new Blob([JSON.stringify(portalDb, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Backup_Pesanan_Admin_${getTodayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Backup JSON diunduh.', 'success');
}

function importBackupJson(e) {
  const file = e.target?.files?.[0];
  if (!file) return;
  const r = new FileReader();
  r.onload = ev => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (!parsed || !Array.isArray(parsed.accounts)) throw new Error('Invalid');
      portalDb = parsed;
      savePortalDb();
      showToast('Data pesanan berhasil diimpor!', 'success');
      renderApp();
    } catch (err) {
      showToast('File JSON tidak valid.', 'error');
    } finally {
      e.target.value = '';
    }
  };
  r.readAsText(file);
}

/* Sinkronisasi real-time antar tab pada origin yang sama */
window.addEventListener('storage', e => {
  if (e.key === PORTAL_STORAGE_KEY && isAdminLoggedIn()) {
    loadPortalDb();
    renderApp();
    showToast('Ada pembaruan pesanan baru!', 'info');
  }
});

document.addEventListener('DOMContentLoaded', () => {
  loadPortalDb();
  renderApp();
});
