# Program Skripsi Anti-Judol (Browser Extension & Server)

Repositori ini berisi program sumber (source code) untuk Skripsi yang berfokus pada deteksi dan pemblokiran konten Judi Online (Judol). Program ini terbagi menjadi dua komponen utama: Ekstensi Browser (Chrome) dan Server Backend (Node.js).

## Fitur Utama

### 1. Ekstensi Browser (Manifest V3)
- **Deteksi Heuristik & DOM Scanner**: Mendeteksi elemen-elemen mencurigakan di halaman web (seperti banner, link, teks) menggunakan sistem skoring berdasarkan kata kunci, TLD berbahaya, dan pola-pola umum iklan judi.
- **Pemblokiran Dinamis**: Menyembunyikan elemen judi secara langsung di halaman dan memblokir popup atau redirect nakal menggunakan injeksi skrip (page patching).
- **Declarative Net Request (DNR)**: Menggunakan fitur native browser untuk memblokir _network request_ ke host judi yang sudah diklasifikasikan.
- **Sinkronisasi Berkala**: Otomatis mengirim laporan URL mencurigakan ke server dan menarik aturan blokir (ruleset) terbaru setiap interval tertentu.

### 2. Server Backend (Node.js + Express)
- **Pengumpul Laporan (Collector)**: Menerima laporan dari pengguna ekstensi mengenai situs-situs atau tautan yang dicurigai sebagai konten judi.
- **Analisis Berbasis AI (Opsional)**: Terintegrasi dengan OpenAI API (GPT-4o-mini) untuk mengklasifikasikan laporan dan menentukan mana yang benar-benar situs judi.
- **Distribusi Ruleset**: Mengelola dan menyediakan daftar _host_ serta kata kunci berbahaya yang selalu diperbarui kepada seluruh pengguna ekstensi, memanfaatkan ETag caching untuk efisiensi jaringan.

## Arsitektur

```
antiJudol/
├── extension/                    # Kode ekstensi Chrome (Manifest V3)
│   ├── manifest.json             # Konfigurasi ekstensi
│   ├── background.js             # Service Worker
│   ├── content.js                # Content Script (DOM Scanner & Blocker)
│   ├── popup.html / popup.js     # User Interface Ekstensi
│   └── rules.json                # Ruleset fallback statis DNR
│
└── server/                       # Server backend (Node.js + Express)
    ├── server.js                 # Server API
    ├── .env                      # Environment Variables (Port, API Key, Token)
    └── data/                     # Penyimpanan JSON lokal
        ├── reports.json          # Kumpulan laporan ekstensi
        └── rules.json            # Aturan blokir terkini
```

## Dokumentasi Teknis

Dokumentasi detail mengenai cara kerja masing-masing modul, komunikasi antar file, serta rincian fungsi dapat dibaca di `extension/DOCUMENTATION.md`. Flowchart sistem dapat dilihat di folder `docs`.

## Cara Instalasi

### Menjalankan Server Lokal
1. Pastikan **Node.js** terinstal.
2. Masuk ke folder `server`: `cd server`
3. Install dependensi: `npm install`
4. Buat file `.env` dan konfigurasikan `PORT`, `ADMIN_TOKEN`, dan `OPENAI_API_KEY` (jika menggunakan AI).
5. Jalankan server: `npm start` atau `node server.js`

### Memasang Ekstensi di Chrome
1. Buka browser Chrome dan akses URL `chrome://extensions/`.
2. Aktifkan **Developer mode** di pojok kanan atas.
3. Klik **Load unpacked** dan pilih folder `extension/` dari repositori ini.
4. Ekstensi siap digunakan! Anda dapat menyesuaikan izin (consent) melalui antarmuka popup ekstensi.
