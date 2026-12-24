# Panel Admin — SiAdmin Guru

Folder khusus **Admin Pengelola** (terpisah dari aplikasi utama guru) untuk memverifikasi pembayaran (BRI, BSI, QRIS) dan mengaktifkan akun guru yang memesan aplikasi SiAdmin Guru.

## Login Admin Default
- **Username:** `admin`
- **Kata Sandi:** `admin2026`
*(Dapat diubah langsung melalui tombol **⚙ Sandi Admin** setelah masuk.)*

## Cara Menjalankan agar Sinkron Otomatis dengan Aplikasi Guru
Letakkan kedua folder (`aplikasi-administrasi-guru` dan `panel-admin-siadmin`) di dalam satu folder yang sama (misal di folder `Downloads`), lalu jalankan server lokal dari folder induknya:
```bash
cd ~/Downloads
python3 -m http.server 8765
```
Lalu buka di browser:
- **Portal & Aplikasi Guru:** `http://localhost:8765/aplikasi-administrasi-guru/`
- **Panel Admin:** `http://localhost:8765/panel-admin-siadmin/`

Karena keduanya berjalan pada alamat localhost yang sama, pesanan baru dari guru langsung muncul di Panel Admin secara real-time, dan tombol **✓ Aktifkan Akun** langsung membuka akses login guru tersebut!
