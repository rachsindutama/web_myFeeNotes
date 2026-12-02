# myFeeNotes

Aplikasi web (PWA) pencatat fee, pemasukan, dan pengeluaran harian berbasis React, Vite, dan Firebase, lengkap dengan integrasi Bot Telegram.

Live URL: https://myfeenotes.web.app

## Fitur Utama

### 1. Autentikasi & Profil
- Daftar akun baru dengan verifikasi email (Firebase Authentication).
- Login email/password dan reset password lewat email.
- Edit profil (nama, nomor telepon, foto profil dengan kompresi otomatis) dan ubah password.

### 2. Dashboard & Ringkasan Transaksi
- Ringkasan real-time Total Saldo, Pemasukan, dan Pengeluaran dari Firestore.
- Grafik tren pemasukan vs pengeluaran interaktif.
- Filter periode transaksi: harian, mingguan, setengah bulanan (cut-off), bulanan, tahunan, dan semua.
- Pencarian transaksi, filter kategori, edit/hapus transaksi beserta foto bukti.
- Ekspor laporan rekap transaksi ke gambar PNG (`html2canvas`).

### 3. Pencatatan Transaksi & Kategori
- Form tambah pemasukan dan pengeluaran dengan tanggal, nominal, kategori, catatan, dan lampiran foto struk/bukti (dikompresi otomatis sebelum diunggah ke Firebase Storage).
- Manajemen kategori kustom (tambah, ubah, dan hapus kategori).

### 4. Integrasi Bot Telegram
- Tautkan akun dari halaman Profil via deep link (`/start <token>`) dan atur status aktif/nonaktif bot.
- Perintah bot yang tersedia:
  - `/masuk <nominal> <catatan>` — mencatat pemasukan.
  - `/keluar <nominal> <catatan>` — mencatat pengeluaran.
- Mendukung mode webhook melalui Firebase Cloud Functions (`functions/index.js`) serta mode polling lokal (`bot.js`).

### 5. Bagikan Aplikasi & Open Graph
- Meta tag Open Graph (`og:*`) dan Twitter Card pada `index.html` serta banner `public/og-image.jpg` (`1200x630`) untuk pratinjau tautan di WhatsApp, Instagram, Threads, dan Telegram.
- Menu bagikan di halaman Profil dengan generator kartu Story 9:16 (PNG) untuk WhatsApp Status, Instagram Story, dan Threads, lengkap dengan pilihan tema, salin tautan, dan dukungan Web Share API.

### 6. Panel Admin & Log Aktivitas
- Halaman `/admin` khusus akun admin untuk memantau pengguna, aktivitas terakhir, dan ringkasan log aktivitas.

### 7. Progressive Web App (PWA)
- Mendukung instalasi ke perangkat mobile maupun desktop menggunakan `vite-plugin-pwa` dan prompt instalasi otomatis.

## Tech Stack

- **Frontend:** React 19, Vite 8, React Router 7, Lucide React, React Icons
- **Backend & Hosting:** Firebase Authentication, Cloud Firestore, Firebase Storage, Firebase Hosting, Cloud Functions (v2)
- **Bot:** `node-telegram-bot-api`
- **Utilitas:** `date-fns`, `html2canvas`, `browser-image-compression`, `vite-plugin-pwa`

## Struktur Folder

```text
├── public/                 # Aset statis (logo.png, og-image.jpg, favicon.svg)
├── src/
│   ├── components/         # BottomNav, InstallPrompt, ShareAppModal
│   ├── firebase/           # Konfigurasi Firebase client SDK
│   ├── pages/              # Login, Dashboard, AddTransaction, Profile, Admin
│   ├── utils/              # activityLogger, admin, shareConfig
│   ├── App.jsx
│   └── main.jsx
├── functions/              # Firebase Cloud Functions untuk webhook Bot Telegram
├── bot.js                  # Runner Bot Telegram lokal (mode polling)
├── setWebhook.js           # Skrip pendaftaran webhook Bot Telegram
├── firebase.json           # Konfigurasi Hosting, Firestore, Storage, Functions
├── firestore.rules         # Aturan keamanan Firestore
└── storage.rules           # Aturan keamanan Firebase Storage
```

## Instalasi & Menjalankan Lokal

1. **Install dependensi:**
   ```bash
   npm install
   ```
   Jika menggunakan Cloud Functions:
   ```bash
   cd functions && npm install && cd ..
   ```

2. **Buat file `.env` di root project:**
   ```env
   VITE_FIREBASE_API_KEY=
   VITE_FIREBASE_AUTH_DOMAIN=
   VITE_FIREBASE_PROJECT_ID=
   VITE_FIREBASE_STORAGE_BUCKET=
   VITE_FIREBASE_MESSAGING_SENDER_ID=
   VITE_FIREBASE_APP_ID=
   VITE_FIREBASE_MEASUREMENT_ID=
   VITE_TELEGRAM_BOT_USERNAME=myfeenotesbot
   VITE_APP_URL=https://myfeenotes.web.app
   TELEGRAM_BOT_TOKEN=
   ```

3. **Jalankan development server:**
   ```bash
   npm run dev
   ```

## Skrip Tersedia

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Menjalankan server pengembangan Vite |
| `npm run build` | Build produksi ke folder `dist/` |
| `npm run preview` | Pratinjau hasil build produksi secara lokal |
| `npm run lint` | Pengecekan kode menggunakan ESLint |
| `npm run bot` | Menjalankan Bot Telegram lokal (`bot.js`) |

## Deploy

Deploy frontend ke Firebase Hosting:
```bash
npm run build
firebase deploy --only hosting
```

Deploy Cloud Functions (webhook Telegram):
```bash
firebase deploy --only functions
```
