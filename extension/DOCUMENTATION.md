# Dokumentasi Teknis Lengkap — Ekstensi Anti-Judol (Extension + Server)

Dokumen ini menjelaskan **secara menyeluruh** arsitektur, fungsi, objek, dan class pada setiap file di ekstensi Anti-Judol beserta server backend-nya. Cakupan meliputi:

1. Struktur file & relasi antar komponen
2. Daftar fungsi, objek, dan konstanta per file
3. Alur lengkap: dari menyalakan → mendeteksi → memblokir → antrean → kirim ke server
4. Trigger pengiriman ke API
5. Contoh data request & response
6. Bagaimana server mengaplikasikan perubahan ruleset ke semua instansi ekstensi

---

## Daftar Isi

- [1. Arsitektur & Struktur File](#1-arsitektur--struktur-file)
- [2. Relasi Antar File](#2-relasi-antar-file)
- [3. Daftar Fungsi, Objek & Konstanta Per File](#3-daftar-fungsi-objek--konstanta-per-file)
- [4. Alur Kerja Lengkap (End-to-End Flow)](#4-alur-kerja-lengkap-end-to-end-flow)
- [5. Trigger Pengiriman ke API](#5-trigger-pengiriman-ke-api)
- [6. Contoh Data Request & Response](#6-contoh-data-request--response)
- [7. Bagaimana Server Mengaplikasikan Perubahan Ruleset](#7-bagaimana-server-mengaplikasikan-perubahan-ruleset)
- [8. Chrome API & Permissions](#8-chrome-api--permissions)

---

## 1. Arsitektur & Struktur File

### Struktur Direktori

```
antiJudol/
├── extension/                    # Kode ekstensi Chrome (Manifest V3)
│   ├── manifest.json             # Konfigurasi ekstensi, permissions, scripts
│   ├── background.js             # Service Worker — otak logika latar belakang
│   ├── content.js                # Content Script — scanner DOM & popup blocker
│   ├── popup.html                # UI popup ekstensi (HTML + inline CSS)
│   ├── popup.js                  # Logic UI popup
│   ├── rules.json                # Ruleset statis DNR (fallback lokal)
│   └── antijudol-testing-module.js  # Modul pengujian
│
└── server/                       # Server backend (Node.js + Express)
    ├── server.js                 # Server utama — API endpoints
    ├── .env                      # Environment variables (PORT, API key, model)
    ├── package.json              # Dependencies (express, cors, dotenv, openai)
    └── data/
        ├── reports.json          # Database laporan dari ekstensi
        └── rules.json            # Ruleset terkini (hasil analisis AI)
```

### Komponen Utama

| Komponen | File | Peran |
|:---|:---|:---|
| **Service Worker** | `background.js` | Mengelola antrean, sinkronisasi rules, DNR blocking, navigasi blocking |
| **Content Script** | `content.js` | Mendeteksi iklan judi di DOM, menyembunyikan elemen, memblokir popup |
| **Popup UI** | `popup.html` + `popup.js` | Antarmuka user untuk consent & toggle on/off |
| **Manifest** | `manifest.json` | Konfigurasi ekstensi, permissions, script registration |
| **Server Backend** | `server.js` | Menerima laporan, mem-proses via OpenAI, mempublikasi ruleset |

---

## 2. Relasi Antar File

```
┌──────────────────────────────────────────────────────────────────┐
│                     BROWSER (Chrome)                             │
│                                                                  │
│  ┌─────────────┐   chrome.runtime    ┌──────────────────────┐   │
│  │  popup.js   │ ◄══════════════════► │   background.js      │   │
│  │  popup.html │   .sendMessage()    │   (Service Worker)    │   │
│  └─────────────┘                     │                       │   │
│                                      │  ┌─────────────────┐ │   │
│  ┌─────────────┐   chrome.runtime    │  │ chrome.storage   │ │   │
│  │ content.js  │ ═══════════════════►│  │ (local + sync)   │ │   │
│  │ (per tab)   │  "antiJudol_        │  └─────────────────┘ │   │
│  └─────────────┘   suspicious"       │                       │   │
│        │                              │  ┌─────────────────┐ │   │
│        │ DOM scan                     │  │ chrome.alarms    │ │   │
│        │ + page patch                 │  │ (aj_auto_sync)   │ │   │
│        ▼                              │  └─────────────────┘ │   │
│   [Halaman Web]                       │                       │   │
│                                       │  ┌─────────────────┐ │   │
│                                       │  │ declarativeNet   │ │   │
│                                       │  │ Request (DNR)    │ │   │
│                                       │  └─────────────────┘ │   │
│                                       └──────────┬───────────┘   │
│                                                  │               │
└──────────────────────────────────────────────────┼───────────────┘
                                                   │ HTTP
                                                   ▼
                                      ┌────────────────────────┐
                                      │    server.js           │
                                      │    (Express)           │
                                      │                        │
                                      │  POST /collect         │
                                      │  POST /admin/flush     │
                                      │  GET  /rules/latest    │
                                      │         │              │
                                      │         ▼              │
                                      │  ┌────────────────┐   │
                                      │  │  OpenAI API     │   │
                                      │  │  (GPT-4o-mini)  │   │
                                      │  └────────────────┘   │
                                      │         │              │
                                      │         ▼              │
                                      │  data/rules.json       │
                                      │  data/reports.json     │
                                      └────────────────────────┘
```

### Arah Komunikasi

| Dari | Ke | Mekanisme | Tipe Pesan |
|:---|:---|:---|:---|
| `content.js` → `background.js` | `chrome.runtime.sendMessage` | `antiJudol_suspicious` (laporan) |
| `popup.js` → `background.js` | `chrome.runtime.sendMessage` | `AJ_PING`, `AJ_GET_QUEUE_INFO`, `AJ_GET_RULESET_META`, `AJ_FORCE_FLUSH_UPLOAD`, `AJ_FORCE_PULL_RULES` |
| `popup.js` → `content.js` | `chrome.tabs.sendMessage` | `AJ_SETTINGS_CHANGED` |
| `popup.js` → `background.js` | `chrome.runtime.sendMessage` | `AJ_SETTINGS_CHANGED` |
| `background.js` → Server | `fetch()` HTTP | `POST /collect`, `POST /admin/flush`, `GET /rules/latest` |
| Server → OpenAI | `fetch()` HTTP | `POST /v1/chat/completions` |

---

## 3. Daftar Fungsi, Objek & Konstanta Per File

### 3.1. `manifest.json`

File konfigurasi ekstensi Manifest V3.

| Field | Nilai | Fungsi |
|:---|:---|:---|
| `manifest_version` | `3` | Menggunakan Manifest V3 (Service Worker, bukan background page) |
| `background.service_worker` | `"background.js"` | Mendaftarkan background script |
| `content_scripts[0].js` | `["content.js"]` | Menyuntikkan content script ke semua URL |
| `content_scripts[0].run_at` | `"document_start"` | Dijalankan **sebelum** DOM selesai dimuat |
| `content_scripts[0].all_frames` | `true` | Juga berjalan di iframe |
| `permissions` | `storage, alarms, tabs, webNavigation, declarativeNetRequest, declarativeNetRequestWithHostAccess` | Izin Chrome API yang digunakan |
| `host_permissions` | `["http://localhost:8787/*"]` | Host yang diizinkan untuk komunikasi server |
| `declarative_net_request.rule_resources` | `[{id: "static", path: "rules.json"}]` | Ruleset statis DNR |

---

### 3.2. `background.js` — Service Worker (581 baris)

#### Konstanta

| Nama | Tipe | Nilai | Fungsi |
|:---|:---|:---|:---|
| `MAX_LOG` | `number` | `500` | Batas maksimum entri log di local storage |
| `SERVER_BASE_URL` | `string` | `"http://104.64.209.29:8787"` | URL server backend |
| `ADMIN_TOKEN_DEV` | `string` | `"dev-token"` | Token admin untuk endpoint `/admin/flush` |
| `KEY_REPORTS` | `string` | `"antiJudol_reports"` | Key storage untuk log mentah |
| `KEY_UPLOAD_QUEUE` | `string` | `"aj_aiQueue"` | Key storage untuk antrean upload |
| `KEY_RULESET_META` | `string` | `"aj_ruleset_meta"` | Key storage untuk metadata ruleset |
| `KEY_FLAGS` | `string` | `"aj_flags"` | Key storage untuk flags fitur (tidak aktif) |
| `SYNC_INTERVAL_MINUTES` | `number` | `4320` (3 hari) | Interval alarm sinkronisasi otomatis |
| `badKeywordsBg` | `string[]` | 20 kata kunci | Kata kunci judi untuk heuristik di background |
| `badTldBg` | `string[]` | 12 TLD | TLD mencurigakan (`.bet`, `.cam`, dll.) |
| `trustedHostsBg` | `string[]` | 15 domain | Domain terpercaya yang tidak boleh diblokir |
| `mediaPlayerHostsBg` | `string[]` | 18 domain | Domain media player yang tidak boleh diblokir |
| `knownRedirectBg` | `string[]` | ~18 domain | Domain yang diketahui redirect ke situs judi |
| `cachedBadHosts` | `Set` | dinamis | Cache host berbahaya dari storage, di-refresh dari `aj_ruleset_hosts` |

#### Fungsi Helper

| Fungsi | Parameter | Return | Fungsi |
|:---|:---|:---|:---|
| `todayKey()` | — | `string` | Mengembalikan tanggal hari ini `"YYYY-MM-DD"` |
| `pickFields(entry)` | `Object` entry | `Object` | Memilih field penting dari entry laporan untuk dikirim (hemat memori) |
| `getQueue()` | — | `Promise<Array>` | Mengambil antrean upload dari `chrome.storage.local` |
| `setQueue(arr)` | `Array` arr | `Promise<boolean>` | Menyimpan antrean upload ke `chrome.storage.local` |
| `getRulesMeta()` | — | `Promise<Object>` | Mengambil metadata ruleset `{ version, etag, updatedAt }` |
| `setRulesMeta(meta)` | `Object` meta | `Promise<boolean>` | Menyimpan metadata ruleset |
| `refreshBadHostsCache()` | — | `void` | Memperbarui `cachedBadHosts` dari `aj_ruleset_hosts` di storage |

#### Fungsi Inti

| Fungsi | Parameter | Return | Fungsi |
|:---|:---|:---|:---|
| `replaceDynamicRulesFromHosts(hosts)` | `string[]` hosts | `Promise<number>` | Mengganti aturan DNR dinamis. Membuat rule `block` untuk setiap host dengan `urlFilter: \|\|host^`. Menghapus rule lama, menambah baru. ID mulai dari 10000. Maksimal 5000 host. |
| `isGamblingUrlBg(urlStr)` | `string` urlStr | `boolean` | Memeriksa URL secara heuristik: skip trusted/media player, cek known redirect, keyword, bad TLD |
| `autoSyncRules()` | — | `Promise<void>` | **(1)** Upload pending queue ke `POST /collect` jika consent diberikan. **(2)** Pull rules terbaru dari `GET /rules/latest` dengan ETag caching (304 Not Modified). Jika rules berubah → update DNR + cache host |

#### Event Listeners

| Event | Handler | Fungsi |
|:---|:---|:---|
| `chrome.runtime.onInstalled` | async handler | Membuat alarm `aj_auto_sync` dengan interval 3 hari. Menambahkan DNR rules statis untuk `knownRedirectBg` + domain judi/shortener yang diketahui (ID 1-999, priority 2) |
| `chrome.alarms.onAlarm` | handler untuk `aj_auto_sync` | Memanggil `autoSyncRules()` setiap 3 hari |
| `chrome.webNavigation.onBeforeNavigate` | handler | Mencegat navigasi. Jika URL terdeteksi judi (via `cachedBadHosts` atau `isGamblingUrlBg`), panggil `chrome.tabs.goBack()` atau `chrome.tabs.remove()`. Hanya frame utama (`frameId === 0`) |
| `chrome.runtime.onMessage` | message router | Router pesan utama — lihat tabel di bawah |

#### Message Router (`chrome.runtime.onMessage`)

| `msg.type` | Pengirim | Aksi | Response |
|:---|:---|:---|:---|
| `AJ_PING` | Any | Health check | `{ ok: true, when: Date.now() }` |
| `antiJudol_suspicious` | `content.js` | Cek consent → simpan ke log (trim ke 60% jika > 500) → masukkan ke antrean upload | `{ ok: true, queued: true }` atau `{ ok: false, reason: "no_consent" }` |
| `AJ_GET_QUEUE_INFO` | `popup.js` | Ambil panjang antrean | `{ length: number }` |
| `AJ_GET_RULESET_META` | `popup.js` | Ambil metadata ruleset | `{ meta: { version, etag, updatedAt } }` |
| `AJ_SETTINGS_CHANGED` | `popup.js` | Jika blocking diaktifkan + consent → reload semua tab | `{ ok: true, refreshed: boolean }` |
| `AJ_FORCE_FLUSH_UPLOAD` | `popup.js` | Upload antrean ke `POST /collect`, opsional trigger `POST /admin/flush` dengan admin token, kosongkan antrean | `{ ok: true, uploaded: number, server: { collect: {...}, flush: {...} } }` |
| `AJ_FORCE_PULL_RULES` | `popup.js` | Pull rules dari `GET /rules/latest` (atau fallback lokal `rules.json`) → update DNR rules + metadata | `{ ok: true, updated: boolean, added: number, version: string }` |

---

### 3.3. `content.js` — Content Script (1102 baris)

Seluruh kode dibungkus dalam IIFE `(() => { "use strict"; ... })()` agar tidak mencemari global scope.

#### Konstanta & Konfigurasi

| Nama | Tipe | Jumlah | Fungsi |
|:---|:---|:---|:---|
| `DEBUG` | `boolean` | — | Flag debug log (`console.log`) |
| `allowDomains` | `string[]` | ~27 | Whitelist domain terpercaya yang tidak pernah diblokir |
| `mediaPlayerDomains` | `string[]` | ~32 | Domain media player (video embed) yang tidak boleh diblokir |
| `badKeywords` | `string[]` | ~50+ | Kata kunci pemicu deteksi judi: "slot", "gacor", "maxwin", "togel", dll. |
| `badTld` | `string[]` | 12 | TLD mencurigakan: `.bet`, `.cam`, `.ink`, `.fun`, `.vip`, dll. |
| `shortenerDomains` | `string[]` | ~20 | Domain URL shortener yang sering dipakai iklan judi |
| `badDomainPatterns` | `RegExp[]` | 10 | Regex pattern domain judi: `/slot\d+/i`, `/hero\d{3}/i`, dll. |
| `knownRedirectDomains` | `string[]` | ~18 | Domain yang redirect ke situs judi |
| `adContainerPattern` | `RegExp` | 1 | Pattern class/id container iklan |
| `commonBannerSizes` | `number[][]` | 12 | Ukuran banner iklan standar (width × height) |
| `videoPlayerSelectors` | `string[]` | 8 | Selector CSS area video player yang harus dilindungi |

#### Fungsi Utilitas

| Fungsi | Parameter | Return | Fungsi |
|:---|:---|:---|:---|
| `safeUrl(str)` | `string` | `URL\|null` | Membuat objek URL aman dari string, return null jika invalid |
| `isAllowed(urlStr)` | `string` | `boolean` | Cek apakah URL di dalam `allowDomains` |
| `hasBadKeyword(text)` | `string` | `boolean` | Cek apakah teks mengandung kata kunci judi |
| `isBadTldUrl(urlStr)` | `string` | `boolean` | Cek apakah URL memiliki TLD mencurigakan |
| `isShortener(urlStr)` | `string` | `boolean` | Cek apakah URL menggunakan domain shortener |
| `isKnownRedirect(urlStr)` | `string` | `boolean` | Cek apakah URL di daftar known redirect |
| `inAdLikeContainer(el)` | `HTMLElement` | `boolean` | Cek apakah elemen berada di container dengan class/id iklan (naik 5 level parent) |
| `isTrustedDomain(hostname)` | `string` | `boolean` | Cek apakah hostname termasuk domain terpercaya |
| `isMediaPlayerDomain(hostname)` | `string` | `boolean` | Cek apakah hostname termasuk media player |
| `isMediaPlayerElement(el)` | `HTMLElement` | `boolean` | Cek apakah elemen atau anak-anaknya mengandung media player (iframe/video dari domain media) |
| `isInsideVideoPlayer(el)` | `HTMLElement` | `boolean` | Cek apakah elemen berada di dalam area video player |

#### Fungsi Skoring

| Fungsi | Parameter | Return | Fungsi |
|:---|:---|:---|:---|
| `scoreUrl(urlStr)` | `string` | `number` | **Skor URL**: +3 keyword judi, +2 bad TLD, +5 known redirect, +1 angka di hostname, +2 shortener |
| `scoreText(text)` | `string` | `number` | **Skor teks**: +4 jika mengandung keyword judi |
| `scoreBannerShape(anchor)` | `HTMLElement` | `number` | **Skor bentuk banner**: +1 anchor hanya berisi gambar, +2 ukuran umum banner, +1 gambar lebar > 60% viewport, +1 gambar GIF |
| `scoreContext(anchor)` | `HTMLElement` | `number` | **Skor konteks**: skor teks parent + +2 jika class/id parent cocok pattern iklan + +1 jika container berisi ≥ 2 gambar iklan |
| `scoreMeta(anchor)` | `HTMLElement` | `number` | **Skor metadata**: +1 jika `target="_blank"` + `rel="nofollow external"`, +3 jika shortener + dalam container iklan |

#### Fungsi Deteksi & Aksi

| Fungsi | Parameter | Return | Fungsi |
|:---|:---|:---|:---|
| `isLikelyGamblingAd(anchor)` | `HTMLElement` | `boolean` | **Fungsi utama deteksi**. Menghitung total skor = `scoreUrl` + `scoreText` (teks link) + `scoreText` (alt img) + `scoreText` (title img) + `scoreBannerShape` + `scoreContext` + `scoreMeta` + bonus container. **Threshold**: skor ≥ 5 → blokir, 3-4 → laporkan saja |
| `reportSuspicious(anchor, score)` | `HTMLElement`, `number` | `void` | Mengirim pesan `antiJudol_suspicious` ke `background.js` dengan payload: `pageHost`, `pageUrl`, `linkHost`, `linkHref`, `linkText`, `imgAlt`, `containerClass`, `containerId`, `score` |
| `hideElement(el)` | `HTMLElement` | `void` | Menyembunyikan elemen: `display: none !important` + `visibility: hidden !important` |
| `scanOnce(root)` | `HTMLElement\|Document` | `void` | Memindai semua `<a>` di root. Untuk setiap anchor yang lolos `isLikelyGamblingAd()`: sembunyikan container (atau hanya link jika di dalam video player). Log statistik scan |

#### Fungsi Popup/Overlay Blocking

| Fungsi | Parameter | Return | Fungsi |
|:---|:---|:---|:---|
| `hideGamblingPopupElements()` | — | `void` | Memindai dan menghapus elemen popup WordPress (`sgpb-*`), teaser, overlay `#overplay`, IDLIX-specific (`.asgdc`, `.batmangcolumn`, `.kalongcolumn`), modul iklan, script ad network, SweetAlert modal judi |
| `blockVideoPrerollAds()` | — | `void` | MutationObserver khusus area player: auto-klik tombol "Skip Ad", sembunyikan overlay iklan, sembunyikan gambar iklan. Juga menjalankan interval 1 detik untuk menangkap skip button yang terlewat |
| `observePopupElements()` | — | `void` | Membuat MutationObserver di `document.documentElement` yang memanggil `hideGamblingPopupElements()` setiap ada perubahan DOM. Juga mengaktifkan `blockVideoPrerollAds()` |

#### Fungsi Page Injection (`injectPagePatch`)

Fungsi ini menyuntikkan `<script>` ke halaman untuk **menimpa fungsi browser asli**. Script yang disuntikkan berisi:

| Mekanisme | Target | Aksi |
|:---|:---|:---|
| 1. `window.open` override | Popup window | Blokir popup ke ad network, cross-origin saat player click guard, body-click popup, dan gambling URL |
| 2. `location.assign()` intercept | Redirect programatik | Blokir jika URL judi |
| 3. `location.replace()` intercept | Redirect programatik | Blokir jika URL judi |
| 4. `location.href` setter intercept | Redirect via assignment | Blokir jika URL judi |
| 5. jQuery `.on('click')` & `.click()` patch | jQuery event handler | Blokir handler di body/document yang mengandung `window.open` atau keyword judi |
| 6. `EventTarget.addEventListener` patch | Native event listener | Blokir click handler di body/doc yang membuka popup, atau click+gambling pattern |
| 7. Body click guard | Body/document click | Flag `__ajInBodyClick` aktif 50ms setelah klik. **Player click guard**: blokir semua popup 3 detik setelah klik area player (IDLIX-specific) |
| 8. History state monitoring | `pushState`/`replaceState` | Blokir jika URL tujuan adalah situs judi |
| 9. First-click protection | Klik awal user | Monitor 3 klik pertama untuk deteksi redirect tersembunyi |
| 10. `setTimeout` intercept | Delayed redirect | Blokir setTimeout ≤ 500ms yang mengandung lokasi redirect + keyword judi |
| 11. Meta refresh blocker | `<meta http-equiv="refresh">` | MutationObserver hapus meta refresh ke URL judi |
| 12. Inline script blocker | `<script>` tanpa src | Kosongkan `textContent` script yang redirect ke URL judi |

#### State & Wiring

| Variabel/Fungsi | Tipe | Fungsi |
|:---|:---|:---|
| `AJ_SETTINGS` | `Object` | State lokal: `{ consentGiven, blockingEnabled, popupBlockEnabled }` |
| `currentHostTrusted` | `boolean` | Apakah hostname halaman saat ini termasuk domain trusted |
| `applySettings()` | `Function` | Jika consent + blocking enabled → panggil `initAntiJudol()`. Jika tidak → disconnect observer |
| `initAntiJudol()` | `Function` | Inisialisasi: jalankan `observePopupElements()` + `scanOnce(document)` + MutationObserver untuk node baru |

**Catatan penting**: `injectPagePatch()` dijalankan **segera** saat content script dimuat (sebelum storage dibaca), karena popup blocking harus aktif seawal mungkin. Hanya scanning DOM yang menunggu consent & settings.

---

### 3.4. `popup.js` — Logic UI Popup (151 baris)

#### Elemen DOM

| Variabel | ID Elemen | Tipe | Fungsi |
|:---|:---|:---|:---|
| `consentEl` | `#consent` | `HTMLInputElement` (checkbox) | Checkbox persetujuan pengguna |
| `toggleEl` | `#toggle` | `HTMLElement` (div) | Toggle switch on/off pemblokiran |
| `statusText` | `#statusText` | `HTMLElement` | Teks status: "Aktif melindungi" / "Nonaktif" / "Menunggu izin" |
| `statusDot` | `#statusDot` | `HTMLElement` | Indikator dot (hijau/abu-abu) |
| `controlCard` | `#controlCard` | `HTMLElement` | Container kartu kontrol |

#### Fungsi

| Fungsi | Parameter | Fungsi |
|:---|:---|:---|
| `updateUI(consent, enabled)` | `boolean`, `boolean` | Mengubah tampilan: toggle class `on`/`disabled`/`active`, update teks status |
| `broadcastChange(partial)` | `Object` | Mengirim `AJ_SETTINGS_CHANGED` ke **(1)** semua tab via `chrome.tabs.sendMessage` dan **(2)** background via `chrome.runtime.sendMessage` |
| `updateQueueCount()` | — | Mengirim `AJ_GET_QUEUE_INFO` ke background, update elemen `#queueCount` |

#### Event Listeners

| Event | Target | Aksi |
|:---|:---|:---|
| `change` | `consentEl` | Simpan `consentGiven` ke `chrome.storage.sync`. Jika consent dicabut → set `blockingEnabled: false` |
| `click` | `toggleEl` | Toggle `blockingEnabled` jika consent sudah diberikan. Simpan ke `chrome.storage.sync` |
| Load awal | — | Baca state dari `chrome.storage.sync`, update UI, update queue count |

---

### 3.5. `server.js` — Server Backend (175 baris)

#### Konfigurasi

| Variabel | Sumber | Default | Fungsi |
|:---|:---|:---|:---|
| `PORT` | `process.env.PORT` | `8787` | Port server |
| `ADMIN_TOKEN` | `process.env.ADMIN_TOKEN` | `"dev-token"` | Token autentikasi untuk `/admin/flush` |
| `OPENAI_API_KEY` | `process.env.OPENAI_API_KEY` | `""` | API key OpenAI |
| `OPENAI_MODEL` | `process.env.OPENAI_MODEL` | `"gpt-4.1-mini"` | Model OpenAI (bisa fine-tuned model) |
| `AUTO_FLUSH_THRESHOLD` | `process.env.AUTO_FLUSH_THRESHOLD` | `50` | Jumlah laporan belum diproses yang memicu auto-flush |
| `DIR` | hardcoded | `"./data"` | Direktori penyimpanan data |
| `FILE_REPORTS` | hardcoded | `"./data/reports.json"` | File database laporan |
| `FILE_RULES` | hardcoded | `"./data/rules.json"` | File ruleset |

#### Fungsi Helper

| Fungsi | Parameter | Return | Fungsi |
|:---|:---|:---|:---|
| `ensureFiles()` | — | `Promise<void>` | Membuat direktori `data/` dan file JSON default jika belum ada |
| `readJSON(path, fallback)` | `string`, `any` | `Promise<any>` | Membaca dan parse file JSON, return fallback jika error |
| `writeJSON(path, obj)` | `string`, `Object` | `Promise<void>` | Menulis objek ke file JSON (pretty-print) |
| `etagFrom(obj)` | `Object` | `string` | Membuat ETag weak hash (`W/sha1`) dari objek JSON |

#### Fungsi Inti

| Fungsi | Parameter | Return | Fungsi |
|:---|:---|:---|:---|
| `performFlush(batchSize)` | `number` (default: 50) | `Promise<Object>` | **(1)** Ambil laporan belum diproses. **(2)** Jika ada OpenAI key → kirim ke OpenAI untuk klasifikasi. Jika tidak → gunakan heuristik (skor ≥ 4 = judol). **(3)** Untuk setiap hasil `judol: true`, tambahkan `linkHost` dan `learn.host` ke set host, `learn.keyword` ke set keyword. **(4)** Tulis rules baru (version increment) dan tandai laporan sebagai `processed` |

#### API Endpoints

| Method | Path | Auth | Fungsi |
|:---|:---|:---|:---|
| `POST` | `/collect` | Tidak | Menerima array laporan dari ekstensi. Deduplikasi, simpan ke `reports.json`. Jika unprocessed ≥ `AUTO_FLUSH_THRESHOLD` → auto `performFlush()` |
| `POST` | `/admin/flush` | `x-admin-token` header | Trigger manual untuk `performFlush()`. Memproses batch laporan melalui OpenAI, update `rules.json` |
| `GET` | `/rules/latest` | Tidak | Mengembalikan ruleset terkini. Mendukung ETag + `304 Not Modified` untuk caching efisien |

#### Middleware

| Middleware | Fungsi |
|:---|:---|
| `express.json({ limit: '1mb' })` | Parse JSON body |
| `cors({ origin: true })` | Izinkan CORS dari semua origin |
| Debug logger | Log setiap request: `[REQ] METHOD /path from IP` |

---

## 4. Alur Kerja Lengkap (End-to-End Flow)

### Tahap 1: Inisialisasi (Menyalakan Ekstensi)

```
1. User menginstal ekstensi
2. Chrome membaca manifest.json
   ├─ Mendaftarkan background.js sebagai Service Worker
   ├─ Mendaftarkan content.js untuk semua URL (run_at: "document_start")
   ├─ Memuat rules.json sebagai static DNR rules
   └─ Mendaftarkan popup.html sebagai action popup

3. chrome.runtime.onInstalled fires di background.js:
   ├─ Membuat alarm "aj_auto_sync" (interval: 3 hari)
   └─ Menambahkan DNR rules untuk known bad domains (ID 1-999):
      ├─ knownRedirectBg (18 domain redirect)
      ├─ URL shortener judi (lae.onl, heylink.cam, dll.)
      └─ Domain judi yang diketahui (damaibet.com, emas5000.biz, dll.)

4. refreshBadHostsCache() dipanggil:
   └─ Memuat aj_ruleset_hosts dari storage ke cachedBadHosts (Set)
```

### Tahap 2: User Membuka Popup & Memberikan Izin

```
1. User klik ikon ekstensi → popup.html ditampilkan
2. popup.js membaca state dari chrome.storage.sync:
   ├─ consentGiven: false (default)
   └─ blockingEnabled: false (default)
3. User mencentang checkbox "Izinkan Anti-Judol"
   ├─ consentGiven = true disimpan ke chrome.storage.sync
   └─ Toggle switch menjadi aktif (bisa diklik)
4. User mengklik toggle switch
   ├─ blockingEnabled = true disimpan ke chrome.storage.sync
   └─ broadcastChange() dipanggil:
       ├─ Kirim AJ_SETTINGS_CHANGED ke semua tab (content.js)
       └─ Kirim AJ_SETTINGS_CHANGED ke background.js
           └─ background.js me-reload semua tab non-chrome
```

### Tahap 3: Deteksi Konten Judi (content.js)

```
1. content.js dimuat di halaman web (document_start)
2. SEGERA: injectPagePatch() disuntikkan (popup/redirect blocker)
   └─ Menimpa window.open, location.assign/replace/href,
      jQuery handlers, addEventListener, setTimeout,
      meta refresh, inline scripts

3. chrome.storage.sync dibaca → AJ_SETTINGS
4. Jika consentGiven && blockingEnabled → applySettings():
   └─ initAntiJudol():
       ├─ observePopupElements():
       │   ├─ hideGamblingPopupElements() — scan popup statis saat ini
       │   ├─ MutationObserver (untuk popup baru yang muncul dinamis)
       │   └─ blockVideoPrerollAds()
       │       ├─ MutationObserver di area player
       │       └─ setInterval 1 detik (auto-skip fallback)
       │
       ├─ scanOnce(document):
       │   └─ Untuk setiap <a> di halaman:
       │       ├─ isLikelyGamblingAd(anchor):
       │       │   ├─ Skip jika sudah dicek (dataset.antiJudolChecked)
       │       │   ├─ Skip jika URL di allowDomains
       │       │   ├─ Hitung skor total:
       │       │   │   score = scoreUrl()      → keyword(+3), badTLD(+2),
       │       │   │                              knownRedirect(+5), angka(+1),
       │       │   │                              shortener(+2)
       │       │   │         + scoreText(linkText) → keyword(+4)
       │       │   │         + scoreText(imgAlt)   → keyword(+4)
       │       │   │         + scoreText(imgTitle)  → keyword(+4)
       │       │   │         + scoreBannerShape()  → single-img(+1),
       │       │   │                                  banner-size(+2),
       │       │   │                                  wide-banner(+1), gif(+1)
       │       │   │         + scoreContext()      → parent-text(+4),
       │       │   │                                  ad-container(+2),
       │       │   │                                  multi-img(+1)
       │       │   │         + scoreMeta()         → blank+nofollow(+1),
       │       │   │                                  shortener-in-ad(+3)
       │       │   │         + ad-container bonus  → external-link(+2)
       │       │   │
       │       │   ├─ Jika skor 3-4: reportSuspicious() → kirim ke background
       │       │   └─ Jika skor ≥ 5: return true (BLOKIR)
       │       │
       │       └─ Jika true:
       │           ├─ Cari container (div iklan / parent div)
       │           ├─ Jika container berisi video player:
       │           │   └─ hideElement(anchor) — hanya link
       │           └─ Jika tidak:
       │               └─ hideElement(container) — seluruh container
       │
       └─ MutationObserver di <html>:
           └─ Setiap ada node baru ditambahkan → scanOnce(node)
```

### Tahap 4: Pelaporan & Antrean (background.js)

```
1. content.js mendeteksi elemen dengan skor 3-4 (mencurigakan)
2. reportSuspicious(anchor, score) dipanggil:
   └─ chrome.runtime.sendMessage({
        type: "antiJudol_suspicious",
        payload: { pageHost, pageUrl, linkHost, linkHref,
                   linkText, imgAlt, containerClass, containerId, score }
      })

3. background.js menerima pesan:
   ├─ Cek consent: jika false → { ok: false, reason: "no_consent" }
   ├─ Tambahkan timestamp: entry.ts = Date.now()
   ├─ Simpan ke KEY_REPORTS (log mentah):
   │   ├─ Push ke array
   │   └─ Jika > 500 entri → trim ke 60% (300 entri terbaru)
   └─ Masukkan ke KEY_UPLOAD_QUEUE (antrean upload):
       └─ Push pickFields(entry) ke array queue
           pickFields() mengambil: pageHost, pageUrl, linkHost,
           linkHref, linkText, imgAlt, containerClass,
           containerId, score, ts
```

### Tahap 5: Pengiriman ke Server

```
Ada 2 trigger pengiriman (lihat bagian 5 untuk detail):

A. OTOMATIS — alarm "aj_auto_sync" setiap 3 hari:
   └─ autoSyncRules():
       1. Cek consent
       2. Jika queue tidak kosong → POST /collect (upload entries)
       3. Jika server merespons ok → kosongkan queue
       4. GET /rules/latest (pull rules baru)

B. MANUAL — user klik tombol di popup:
   └─ Pesan AJ_FORCE_FLUSH_UPLOAD:
       1. POST /collect (upload entries)
       2. POST /admin/flush (trigger pemrosesan AI)
       3. Kosongkan queue lokal
```

### Tahap 6: Server Memproses & Update Rules

```
1. POST /collect menerima entries[]:
   ├─ Deduplikasi (key = pageHost + linkHref + containerClass)
   ├─ Simpan ke data/reports.json (processed: false)
   └─ Jika unprocessed ≥ 50 → AUTO-FLUSH:
       └─ performFlush(50)

2. performFlush():
   ├─ Ambil batch laporan belum diproses
   ├─ Jika OPENAI_API_KEY ada:
   │   └─ POST ke OpenAI /v1/chat/completions:
   │       ├─ System: "Jawab HANYA JSON valid."
   │       └─ User: "Kembalikan JSON array...
   │                 {judol: true|false, confidence: 0..1,
   │                  learn: {host?: string, keyword?: string}}"
   │       Response: Array klasifikasi per item
   ├─ Jika OPENAI_API_KEY kosong:
   │   └─ Heuristik: judol = (score >= 4), confidence = score/6
   │
   └─ Update rules:
       ├─ Untuk setiap item judol=true:
       │   ├─ Tambah learn.host ke hosts Set
       │   ├─ Tambah src.linkHost ke hosts Set
       │   └─ Tambah learn.keyword ke keywords Set
       ├─ Increment version
       ├─ Tulis ke data/rules.json
       └─ Tandai laporan sebagai processed=true
```

### Tahap 7: Distribusi Rules ke Semua Instansi

```
1. Setiap ekstensi (instansi) secara PERIODIK (3 hari):
   └─ autoSyncRules() → GET /rules/latest
       ├─ Request Header: If-None-Match: "<etag sebelumnya>"
       ├─ Jika rules belum berubah → 304 Not Modified (skip)
       └─ Jika rules berubah:
           ├─ Parse response: { version, hosts[], keywords[] }
           ├─ replaceDynamicRulesFromHosts(hosts):
           │   ├─ Hapus semua DNR rules lama (ID ≥ 10000)
           │   └─ Tambah rule baru: untuk setiap host →
           │       { id: 10000+i, priority: 1, action: "block",
           │         condition: { urlFilter: "||host^",
           │         resourceTypes: [...] } }
           ├─ setRulesMeta({ version, etag, updatedAt })
           ├─ Simpan hosts ke aj_ruleset_hosts di storage
           └─ refreshBadHostsCache() → update cachedBadHosts Set

2. Atau MANUAL lewat popup → AJ_FORCE_PULL_RULES:
   └─ Proses sama seperti di atas
```

---

## 5. Trigger Pengiriman ke API

Ada **3 trigger** yang menyebabkan data dikirimkan ke server:

### Trigger 1: Alarm Otomatis (Periodik setiap 3 hari)

| Aspek | Detail |
|:---|:---|
| **Mekanisme** | `chrome.alarms.onAlarm` → `autoSyncRules()` |
| **Interval** | Setiap 4320 menit (3 hari) |
| **Kondisi** | `consentGiven === true` **DAN** `SERVER_BASE_URL` diset **DAN** queue tidak kosong |
| **Endpoint** | `POST /collect` (upload queue) lalu `GET /rules/latest` (pull rules) |
| **Catatan** | Alarm dibuat saat `onInstalled` dan bertahan selama ekstensi terpasang |

### Trigger 2: Manual Force Flush dari Popup

| Aspek | Detail |
|:---|:---|
| **Mekanisme** | User menekan tombol → `AJ_FORCE_FLUSH_UPLOAD` |
| **Kondisi** | `consentGiven === true` **DAN** queue tidak kosong |
| **Endpoint** | `POST /collect` → `POST /admin/flush` (dengan admin token) |
| **Catatan** | Ini satu-satunya cara ekstensi men-trigger `/admin/flush` secara langsung |

### Trigger 3: Auto-Flush di Server (Threshold Tercapai)

| Aspek | Detail |
|:---|:---|
| **Mekanisme** | Setelah `POST /collect` menyimpan data, server mengecek jumlah `unprocessed` |
| **Kondisi** | `unprocessed ≥ AUTO_FLUSH_THRESHOLD (default: 50)` **DAN** `OPENAI_API_KEY` ada |
| **Endpoint** | Server internal memanggil `performFlush()` secara otomatis |
| **Catatan** | Ini terjadi di sisi server, bukan ekstensi. Ekstensi tidak perlu mengirim request tambahan |

---

## 6. Contoh Data Request & Response

### 6.1. `POST /collect` — Upload Laporan

**Request:**
```http
POST /collect HTTP/1.1
Host: 104.64.209.29:8787
Content-Type: application/json

{
  "entries": [
    {
      "pageHost": "oploverz.mom",
      "pageUrl": "https://oploverz.mom/",
      "linkHost": "happylink.pro",
      "linkHref": "https://happylink.pro/oploverz",
      "linkText": "",
      "imgAlt": "galaxy77",
      "containerClass": "blox mlb kln",
      "containerId": "",
      "score": 4,
      "ts": 1764667778374
    },
    {
      "pageHost": "tv10.idlixku.com",
      "pageUrl": "https://tv10.idlixku.com/movie/tron-ares-2025/",
      "linkHost": "rebrand.ly",
      "linkHref": "https://rebrand.ly/ID288",
      "linkText": "",
      "imgAlt": "QQ288",
      "containerClass": "batmangcolumn",
      "containerId": "",
      "score": 4,
      "ts": 1764864741064
    }
  ]
}
```

**Response (sukses, tanpa auto-flush):**
```json
{
  "ok": true,
  "added": 2,
  "total": 30,
  "autoFlush": null
}
```

**Response (sukses, dengan auto-flush karena ≥ 50 unprocessed):**
```json
{
  "ok": true,
  "added": 5,
  "total": 55,
  "autoFlush": {
    "ok": true,
    "batch": 50,
    "rulesVersion": 5,
    "hosts": 15,
    "keywords": 3
  }
}
```

**Response (error — entries kosong):**
```json
{
  "ok": false,
  "error": "entries[] required"
}
```

---

### 6.2. `POST /admin/flush` — Trigger Pemrosesan AI

**Request:**
```http
POST /admin/flush HTTP/1.1
Host: 104.64.209.29:8787
Content-Type: application/json
x-admin-token: dev-token

{
  "batchSize": 10
}
```

**Internal: Server mengirim ke OpenAI API:**
```http
POST /v1/chat/completions HTTP/1.1
Host: api.openai.com
Authorization: Bearer sk-proj-...
Content-Type: application/json

{
  "model": "ft:gpt-4o-mini-2024-07-18:personal:ad-classifier:D2wH6Kfx",
  "temperature": 0,
  "messages": [
    {
      "role": "system",
      "content": "Jawab HANYA JSON valid."
    },
    {
      "role": "user",
      "content": "Kembalikan JSON array (panjang 2). \nSetiap elemen: {\"judol\": true|false, \"confidence\": 0..1, \"learn\": {\"host?\": string|null, \"keyword?\": string|null}}\nData:\n[\n  {\n    \"pageHost\": \"oploverz.mom\",\n    \"linkHost\": \"happylink.pro\",\n    \"linkHref\": \"https://happylink.pro/oploverz\",\n    \"linkText\": \"\",\n    \"imgAlt\": \"galaxy77\",\n    \"containerClass\": \"blox mlb kln\",\n    \"score\": 4\n  },\n  {\n    \"pageHost\": \"tv10.idlixku.com\",\n    \"linkHost\": \"rebrand.ly\",\n    \"linkHref\": \"https://rebrand.ly/ID288\",\n    \"linkText\": \"\",\n    \"imgAlt\": \"QQ288\",\n    \"containerClass\": \"batmangcolumn\",\n    \"score\": 4\n  }\n]"
    }
  ]
}
```

**Response dari OpenAI (contoh):**
```json
{
  "choices": [
    {
      "message": {
        "content": "[{\"judol\":true,\"confidence\":0.92,\"learn\":{\"host\":\"happylink.pro\",\"keyword\":\"galaxy77\"}},{\"judol\":true,\"confidence\":0.98,\"learn\":{\"host\":\"rebrand.ly\",\"keyword\":null}}]"
      }
    }
  ]
}
```

**Response `/admin/flush` ke ekstensi:**
```json
{
  "ok": true,
  "batch": 2,
  "rulesVersion": 5,
  "hosts": 15,
  "keywords": 1
}
```

**Response (unauthorized):**
```json
{
  "ok": false,
  "error": "unauthorized"
}
```

**Response (tidak ada data untuk diproses):**
```json
{
  "ok": true,
  "empty": true
}
```

---

### 6.3. `GET /rules/latest` — Pull Ruleset Terbaru

**Request (pertama kali, tanpa ETag):**
```http
GET /rules/latest HTTP/1.1
Host: 104.64.209.29:8787
```

**Response:**
```http
HTTP/1.1 200 OK
ETag: "W/a3f8d2e1b4c5..."
Content-Type: application/json

{
  "version": 4,
  "updatedAt": 1770626754561,
  "hosts": [
    "slotmaxwin.com",
    "rebrand.ly",
    "happylink.pro",
    "linkmovie.org",
    "tv10.idlixku.com"
  ],
  "keywords": [
    "galaxy77"
  ]
}
```

**Request (dengan ETag — caching):**
```http
GET /rules/latest HTTP/1.1
Host: 104.64.209.29:8787
If-None-Match: "W/a3f8d2e1b4c5..."
```

**Response (rules belum berubah):**
```http
HTTP/1.1 304 Not Modified
```

---

## 7. Bagaimana Server Mengaplikasikan Perubahan Ruleset

### Proses Update Rules di Server

```
┌─────────────────────────────────────────────────────┐
│              SERVER (performFlush)                    │
│                                                      │
│  1. Baca reports.json                                │
│     └─ Filter: processed === false                   │
│     └─ Ambil batch (max 50)                          │
│                                                      │
│  2. Kirim ke OpenAI:                                 │
│     ├─ Input: array objek laporan                    │
│     └─ Output: array { judol, confidence, learn }    │
│                                                      │
│  3. Untuk setiap hasil judol === true:               │
│     ├─ hostSet.add(learn.host)    ← domain baru      │
│     ├─ hostSet.add(src.linkHost)  ← dari laporan     │
│     └─ kwSet.add(learn.keyword)   ← keyword baru     │
│                                                      │
│  4. Tulis rules.json baru:                           │
│     {                                                │
│       version: versi_lama + 1,                       │
│       updatedAt: Date.now(),                         │
│       hosts: [...semua host unik],                   │
│       keywords: [...semua keyword unik]              │
│     }                                                │
│                                                      │
│  5. Tandai laporan processed = true                  │
└─────────────────────────────────────────────────────┘
```

### Proses Distribusi ke Semua Instansi Ekstensi

Server menggunakan model **PULL** (bukan push). Setiap instansi ekstensi secara mandiri mengambil rules terbaru:

```
┌──────────────────────────────────────────────────────────────┐
│  SEMUA INSTANSI EKSTENSI (masing-masing independen)          │
│                                                              │
│  Setiap 3 hari (ATAU manual dari popup):                     │
│                                                              │
│  ┌─────────┐   GET /rules/latest    ┌──────────┐            │
│  │Instansi │ ──────────────────────► │ Server   │            │
│  │ Eks. A  │   If-None-Match: etag  │          │            │
│  │         │ ◄────────────────────── │ 200/304  │            │
│  └────┬────┘                        └──────────┘            │
│       │                                                      │
│       ▼ Jika 200 (rules berubah):                            │
│                                                              │
│  1. replaceDynamicRulesFromHosts(response.hosts):            │
│     ├─ Hapus semua DNR rules lama (ID ≥ 10000)              │
│     └─ Buat DNR rules baru untuk setiap host:               │
│         Rule = {                                             │
│           id: 10000 + index,                                 │
│           priority: 1,                                       │
│           action: { type: "block" },                         │
│           condition: {                                       │
│             urlFilter: "||hostname^",                        │
│             resourceTypes: ["main_frame", "sub_frame",       │
│               "stylesheet", "script", "image",               │
│               "xmlhttprequest", "ping", "other"]             │
│           }                                                  │
│         }                                                    │
│         → Chrome secara native memblokir request ke host     │
│                                                              │
│  2. setRulesMeta({ version, etag, updatedAt })               │
│     → Simpan metadata untuk caching berikutnya               │
│                                                              │
│  3. chrome.storage.local.set({ aj_ruleset_hosts: hosts })    │
│     → Simpan daftar host ke storage                          │
│                                                              │
│  4. refreshBadHostsCache()                                   │
│     → Update cachedBadHosts (Set) di memori                  │
│     → Digunakan oleh webNavigation.onBeforeNavigate          │
│       untuk memblokir navigasi ke host berbahaya             │
│                                                              │
│  HASIL:                                                      │
│  ├─ DNR rules aktif → Chrome blokir request di network level │
│  ├─ cachedBadHosts aktif → Navigasi blocking di browser level│
│  └─ Efek langsung tanpa perlu reload ekstensi                │
└──────────────────────────────────────────────────────────────┘
```

### Ringkasan: Bagaimana Rules Baru Sampai ke Semua User

| Langkah | Aktor | Aksi |
|:---|:---|:---|
| 1 | Ekstensi (content.js) | Mendeteksi elemen mencurigakan dengan skor 3-4, kirim ke background |
| 2 | Background.js | Menyimpan ke antrean upload |
| 3 | Background.js (alarm/manual) | Upload antrean ke `POST /collect` |
| 4 | Server | Menyimpan laporan, auto-flush jika ≥ 50 unprocessed |
| 5 | Server → OpenAI | Mengklasifikasi laporan: judol true/false + host/keyword baru |
| 6 | Server | Update `rules.json` dengan host dan keyword baru |
| 7 | **SEMUA instansi ekstensi** | Periodik (3 hari) `GET /rules/latest` → update DNR rules + cache |
| 8 | Chrome Browser | Secara **native** memblokir semua request ke host yang terdaftar di DNR |

> **Key Insight**: Satu user bisa menemukan situs judi baru → dilaporkan → diverifikasi AI → masuk ruleset → otomatis terdistribusi ke SEMUA user ekstensi dalam siklus sinkronisasi berikutnya. Ini adalah sistem **crowd-sourced threat detection**.

---

## 8. Chrome API & Permissions

| Permission | API | Digunakan di | Fungsi |
|:---|:---|:---|:---|
| `storage` | `chrome.storage.local` | `background.js` | Menyimpan log, antrean, metadata rules, cache host |
| `storage` | `chrome.storage.sync` | `popup.js`, `content.js`, `background.js` | Menyimpan settings user (consent, blocking) — sync antar device |
| `alarms` | `chrome.alarms` | `background.js` | Penjadwalan sinkronisasi otomatis setiap 3 hari |
| `tabs` | `chrome.tabs.query`, `.sendMessage`, `.reload`, `.remove`, `.goBack` | `background.js`, `popup.js` | Manajemen tab: broadcast settings, reload, tutup tab judi |
| `webNavigation` | `chrome.webNavigation.onBeforeNavigate` | `background.js` | Intercept navigasi sebelum load, blokir navigasi ke situs judi |
| `declarativeNetRequest` | `chrome.declarativeNetRequest.updateDynamicRules`, `.getDynamicRules` | `background.js` | Membuat/update aturan DNR: blokir HTTP request ke domain judi |
| `declarativeNetRequestWithHostAccess` | (sama) | `background.js` | Izin tambahan agar DNR berfungsi pada host yang diakses |

### Content Script API (Tidak memerlukan permission khusus)

| API | Digunakan di | Fungsi |
|:---|:---|:---|
| `chrome.runtime.sendMessage` | `content.js` | Kirim laporan ke background |
| `chrome.runtime.onMessage` | `content.js` | Menerima `AJ_SETTINGS_CHANGED` dari popup |
| `chrome.storage.sync.get` | `content.js` | Membaca settings saat inisialisasi |
| DOM API (`querySelector`, `MutationObserver`) | `content.js` | Scanning dan manipulasi elemen halaman |
| Page Script Injection (`document.createElement('script')`) | `content.js` | Menyuntikkan kode ke page context untuk override `window.open`, dll. |
