// background.js — MV3 Service Worker
// Queue kandidat -> upload (simulasi lokal jika belum ada server).
// Pull rules: ambil dari server kalau ada, fallback ke rules.json lokal.
// DNR dynamic update + meta versi rules.

/**
 * Batas maksimum entri log yang disimpan di local storage.
 * @constant {number}
 */
const MAX_LOG = 500;

// ===== Server config =====
// Untuk pengujian lokal: sesuaikan dengan PORT di server.js / .env
/**
 * URL dasar server backend untuk sinkronisasi rules dan upload laporan.
 * @constant {string}
 */
const SERVER_BASE_URL = "http://104.64.209.29:8787";

// Token admin HANYA untuk DEV lokal.
// Di server.js default-nya ADMIN_TOKEN || 'dev-token'.
// Untuk production, sebaiknya kosongkan atau jangan dipakai di extension.
/**
 * Token admin untuk keperluan pengembangan/debug.
 * @constant {string}
 */
const ADMIN_TOKEN_DEV = "dev-token";

// ===== Storage keys =====
/** @constant {string} Key untuk menyimpan log laporan mentah di local storage. */
const KEY_REPORTS = "antiJudol_reports";     // log mentah
/** @constant {string} Key untuk menyimpan antrean upload di local storage. */
const KEY_UPLOAD_QUEUE = "aj_aiQueue";            // antrean kandidat (re-use key lama)
/** @constant {string} Key untuk menyimpan metadata ruleset (versi, etag, tanggal update). */
const KEY_RULESET_META = "aj_ruleset_meta";       // { version, etag, updatedAt }
/** @constant {string} Key untuk flags fitur (tidak aktif saat ini). */
const KEY_FLAGS = "aj_flags";              // { aiEnabled?:boolean } (tidak dipakai di versi ini)

// ===== Helpers =====
/**
 * Mengembalikan string tanggal hari ini dalam format YYYY-MM-DD.
 * @returns {string} Tanggal hari ini.
 */
function todayKey() { return new Date().toISOString().slice(0, 10); }

/**
 * Memilih field tertentu dari objek entry laporan untuk disimpan agar hemat memori.
 * @param {Object} entry - Objek laporan lengkap.
 * @returns {Object} Objek laporan yang sudah disederhanakan.
 */
function pickFields(entry) {
  return {
    pageHost: entry.pageHost || "",
    pageUrl: entry.pageUrl || "",
    linkHost: entry.linkHost || "",
    linkHref: entry.linkHref || "",
    linkText: entry.linkText || "",
    imgAlt: entry.imgAlt || "",
    containerClass: entry.containerClass || "",
    containerId: entry.containerId || "",
    score: entry.score ?? 0,
    ts: entry.ts || Date.now()
  };
}

// ===== Queue helpers =====
/**
 * Mengambil antrean upload dari local storage.
 * @returns {Promise<Array>} Promise yang menyelesaikan dengan array antrean.
 */
function getQueue() {
  return new Promise(res => {
    chrome.storage.local.get({ [KEY_UPLOAD_QUEUE]: [] }, bag => {
      res(bag[KEY_UPLOAD_QUEUE] || []);
    });
  });
}

/**
 * Menyimpan array antrean upload ke local storage.
 * @param {Array} arr - Array antrean baru.
 * @returns {Promise<boolean>} Promise yang menyelesaikan dengan true jika berhasil.
 */
function setQueue(arr) {
  return new Promise(res => {
    chrome.storage.local.set({ [KEY_UPLOAD_QUEUE]: arr || [] }, () => res(true));
  });
}

// ===== Ruleset meta =====
/**
 * Mengambil metadata ruleset saat ini dari local storage.
 * @returns {Promise<Object>} Promise yang menyelesaikan dengan objek metadata.
 */
async function getRulesMeta() {
  return new Promise(res => {
    chrome.storage.local.get({ [KEY_RULESET_META]: { version: "-", updatedAt: 0, etag: "" } }, bag => {
      res(bag[KEY_RULESET_META] || { version: "-", updatedAt: 0, etag: "" });
    });
  });
}

/**
 * Menyimpan metadata ruleset baru ke local storage.
 * @param {Object} meta - Objek metadata baru.
 * @returns {Promise<boolean>} Promise yang menyelesaikan dengan true jika berhasil.
 */
async function setRulesMeta(meta) {
  return new Promise(res => {
    chrome.storage.local.set({ [KEY_RULESET_META]: meta }, () => res(true));
  });
}

// ===== Dynamic Rules (DNR) =====
/**
 * Mengganti aturan dinamis Declarative Net Request (DNR) berdasarkan daftar host.
 * Aturan ini akan memblokir request ke host yang terdaftar.
 * @param {string[]} hosts - Array hostname yang akan diblokir.
 * @returns {Promise<number>} Jumlah aturan yang ditambahkan.
 */
async function replaceDynamicRulesFromHosts(hosts = []) {
  // Bangun rules block sederhana dari daftar host
  const baseId = 10000;
  const addRules = hosts.slice(0, 5000).map((h, i) => ({
    id: baseId + i,
    priority: 1,
    action: { type: "block" },
    condition: {
      urlFilter: `||${h}^`,
      resourceTypes: ["main_frame", "sub_frame", "stylesheet", "script", "image", "xmlhttprequest", "ping", "other"]
    }
  }));

  const current = await chrome.declarativeNetRequest.getDynamicRules();
  const removeIds = current.map(r => r.id);

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: removeIds,
    addRules
  });

  return addRules.length;
}

// ===== WebNavigation: Browser-level redirect blocking =====
/**
 * Daftar kata kunci berbahaya untuk deteksi URL di level background.
 * @constant {string[]}
 */
const badKeywordsBg = [
  "slot", "judi", "casino", "kasino", "togel", "toto", "sbobet",
  "maxwin", "gacor", "rtp", "jackpot", "scatter", "slot88", "slot777",
  "parlay", "bandarxl", "hero388", "388hero", "pentaslot", "gbo338"
];

/**
 * Daftar TLD (Top Level Domain) yang sering digunakan situs judi.
 * @constant {string[]}
 */
const badTldBg = [".bet", ".cam", ".ink", ".fun", ".vip", ".xyz", ".online", ".live", ".site", ".shop", ".biz", ".space"];

/**
 * Daftar host terpercaya yang tidak boleh diblokir oleh background heuristic.
 * @constant {string[]}
 */
const trustedHostsBg = [
  "google.com", "google.co.id", "youtube.com", "facebook.com",
  "twitter.com", "instagram.com", "tiktok.com", "linkedin.com",
  "github.com", "stackoverflow.com", "wikipedia.org",
  "microsoft.com", "apple.com", "amazon.com", "chrome.google.com"
];

// Media player domains — JANGAN blokir
/**
 * Daftar domain media player/streaming yang sering di-embed, tidak boleh diblokir.
 * @constant {string[]}
 */
const mediaPlayerHostsBg = [
  "youtube.com", "youtu.be", "dailymotion.com", "vimeo.com",
  "ok.ru", "vk.com", "archive.org",
  "mp4upload.com", "streamtape.com", "filemoon.sx", "filemoon.to",
  "doodstream.com", "dood.to", "dood.wf", "dood.watch",
  "mega.nz", "streamable.com", "rumble.com", "odysee.com",
  "blogger.com", "blogspot.com", "drive.google.com",
  "jeniusplay.com",
  "disqus.com", "disquscdn.com"
];

// Known redirect domains — domain "bersih" yang redirect ke judi
/**
 * Daftar domain yang diketahui melakukan redirect ke situs judi.
 * @constant {string[]}
 */
const knownRedirectBg = [
  "stkawaii.com", "animein.link",
  "gelutbetearth.com", "menujupenta.site", "akseskaiko.cam",
  "terbangrusia.site", "vpn89.site", "orangarab.fun",
  "bergurukecina.fun", "joiboy.ink", "akainu.ink",
  "linkmasuk.vip", "server-x7.xyz",
  // Ad network domains (popup/overlay injectors)
  "congerstunish.com", "disableclick.xyz", "pushprofit.net",
  "juicyads.com", "exoclick.com", "trafficjunky.net"
];

/**
 * Memeriksa apakah URL berpotensi situs judi berdasarkan heuristik sederhana (keyword, TLD).
 * @param {string} urlStr - URL yang akan diperiksa.
 * @returns {boolean} True jika URL mencurigakan.
 */
function isGamblingUrlBg(urlStr) {
  if (!urlStr) return false;
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    // Skip trusted domains
    if (trustedHostsBg.some(d => host === d || host.endsWith("." + d))) return false;
    // Skip media player domains
    if (mediaPlayerHostsBg.some(d => host === d || host.endsWith("." + d))) return false;
    // Skip chrome:// and extension URLs
    if (u.protocol === "chrome:" || u.protocol === "chrome-extension:") return false;
    // Langsung blokir known redirect domains
    if (knownRedirectBg.some(d => host === d || host.endsWith("." + d))) return true;
    // Check keywords in URL
    const lower = urlStr.toLowerCase();
    if (badKeywordsBg.some(k => lower.includes(k))) return true;
    // Check bad TLDs
    if (badTldBg.some(tld => host.endsWith(tld))) return true;
  } catch { }
  return false;
}

// Cache known bad hosts dari storage
let cachedBadHosts = new Set();
/**
 * Memperbarui cache host berbahaya dari storage agar akses lebih cepat.
 */
function refreshBadHostsCache() {
  chrome.storage.local.get({ aj_ruleset_hosts: [] }, (bag) => {
    cachedBadHosts = new Set((bag.aj_ruleset_hosts || []).map(h => h.toLowerCase()));
  });
}
refreshBadHostsCache();

// Listen for navigation events and block gambling redirects
if (chrome.webNavigation) {
  /**
   * Listener `onBeforeNavigate` untuk memblokir navigasi ke situs judi di level browser.
   * Ini menangkap redirect yang mungkin lolos dari content script.
   */
  chrome.webNavigation.onBeforeNavigate.addListener((details) => {
    // Hanya proses navigasi di frame utama (bukan iframe)
    if (details.frameId !== 0) return;

    try {
      const u = new URL(details.url);
      const host = u.hostname.toLowerCase();

      // Cek apakah host ada di daftar known bad hosts dari server
      const isKnownBad = cachedBadHosts.has(host) ||
        [...cachedBadHosts].some(bh => host.endsWith("." + bh));

      if (isKnownBad || isGamblingUrlBg(details.url)) {
        // Langsung go back tanpa about:blank (seperti adblocker)
        chrome.tabs.goBack(details.tabId).catch(() => {
          // Jika tidak bisa goBack (tidak ada history), tutup tab
          chrome.tabs.remove(details.tabId).catch(() => { });
        });
        console.log("[AntiJudol BG] Navigation blocked:", details.url);
      }
    } catch { }
  });
}

// ===== Alarms for auto-sync =====
// Sync interval: 3 hari = 4320 menit
const SYNC_INTERVAL_MINUTES = 3 * 24 * 60; // 3 hari

/**
 * Listener `onInstalled` untuk inisialisasi awal saat ekstensi dipasang/diupdate.
 * Membuat alarm sinkronisasi dan menambahkan aturan DNR statis untuk domain berbahaya yang dikenal.
 */
chrome.runtime.onInstalled.addListener(async () => {
  chrome.alarms.create("aj_auto_sync", { periodInMinutes: SYNC_INTERVAL_MINUTES });
  console.log("[AUTO-SYNC] Alarm created, interval:", SYNC_INTERVAL_MINUTES, "minutes");

  // Tambah known redirect domains sebagai DNR rules (blokir silent di network level)
  const knownBadDomains = [
    ...knownRedirectBg,
    // URL shortener yang umum dipakai judi
    "lae.onl", "heylink.cam", "linkgw.me", "cepaturl.com",
    "infodomain.space", "pastibagus.com", "happylink.pro",
    // Domain judi yang diketahui
    "damaibet.com", "emas5000.biz", "qqsawer.biz"
  ];

  // Buat DNR rules untuk known bad domains (id range 1-999, terpisah dari server rules 10000+)
  const dnrRules = knownBadDomains.map((domain, i) => ({
    id: i + 1,
    priority: 2,
    action: { type: "block" },
    condition: {
      urlFilter: `||${domain}^`,
      resourceTypes: ["main_frame", "sub_frame", "script", "image", "xmlhttprequest", "ping", "other"]
    }
  }));

  try {
    // Hapus rules lama di range 1-999 dan tambah yang baru
    const current = await chrome.declarativeNetRequest.getDynamicRules();
    const removeIds = current.filter(r => r.id < 10000).map(r => r.id);
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: removeIds,
      addRules: dnrRules
    });
    console.log("[DNR] Added", dnrRules.length, "known bad domain rules");
  } catch (e) {
    console.warn("[DNR] Error adding known bad rules:", e);
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "aj_auto_sync") {
    console.log("[AUTO-SYNC] Periodic sync triggered at", new Date().toISOString());
    await autoSyncRules();
  }
});

// ===== Auto-sync: upload queue + pull rules =====
/**
 * Melakukan sinkronisasi otomatis:
 * 1. Mengunggah laporan tertunda (queue) ke server.
 * 2. Mengambil (pull) update rules terbaru dari server.
 */
async function autoSyncRules() {
  try {
    // 1. Upload pending queue jika ada consent
    const { consentGiven } = await new Promise(res =>
      chrome.storage.sync.get({ consentGiven: false }, res)
    );

    if (consentGiven && SERVER_BASE_URL) {
      const queue = await getQueue();
      if (queue.length > 0) {
        console.log("[AUTO-SYNC] Uploading", queue.length, "pending entries");
        const respCollect = await fetch(`${SERVER_BASE_URL}/collect`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entries: queue })
        });
        const jsonCollect = await respCollect.json().catch(() => ({}));
        console.log("[AUTO-SYNC] Collect result:", jsonCollect);

        // Kosongkan queue setelah sukses upload
        if (jsonCollect.ok) {
          await setQueue([]);
        }
      }
    }

    // 2. Pull latest rules dari server
    if (SERVER_BASE_URL) {
      const meta = await getRulesMeta();
      const resp = await fetch(`${SERVER_BASE_URL}/rules/latest`, {
        headers: meta.etag ? { "If-None-Match": meta.etag } : {}
      });

      if (resp.status === 304) {
        console.log("[AUTO-SYNC] Rules unchanged (304)");
        return;
      }

      const etag = resp.headers.get("ETag") || "";
      const json = await resp.json();
      const hosts = Array.isArray(json.hosts) ? json.hosts : [];
      const version = json.version || new Date().toISOString().slice(0, 10);

      const added = await replaceDynamicRulesFromHosts(hosts);
      await setRulesMeta({ version, etag, updatedAt: Date.now() });
      // Simpan hosts dan refresh cache untuk webNavigation blocker
      await new Promise(r => chrome.storage.local.set({ aj_ruleset_hosts: hosts }, r));
      refreshBadHostsCache();
      console.log("[AUTO-SYNC] Rules updated, version:", version, "hosts:", added);
    }
  } catch (e) {
    console.error("[AUTO-SYNC] Error:", e);
  }
}

// ===== Message Router =====
/**
 * Router utama pesan antar komponen ekstensi (content script <-> background <-> popup).
 * Menangani request seperti: PING, suspicious report, queue info, force flush, force pull.
 */
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;

  // Health
  if (msg.type === "AJ_PING") {
    sendResponse({ ok: true, when: Date.now() });
    return;
  }

  // Dari content.js: kandidat mencurigakan -> log + queue
  if (msg.type === "antiJudol_suspicious" && msg.payload) {
    chrome.storage.sync.get({ consentGiven: false }, ({ consentGiven }) => {
      if (!consentGiven) {
        sendResponse && sendResponse({ ok: false, reason: "no_consent" });
        return;
      }

      const entry = { ...msg.payload, ts: Date.now() };

      // simpan ke log
      chrome.storage.local.get({ [KEY_REPORTS]: [] }, bag => {
        const arr = bag[KEY_REPORTS];
        arr.push(entry);
        const safeArr = arr.length > MAX_LOG ? arr.slice(-Math.floor(MAX_LOG * 0.6)) : arr;
        chrome.storage.local.set({ [KEY_REPORTS]: safeArr });
      });

      // masukkan antrean upload
      getQueue().then(q => {
        q.push(pickFields(entry));
        setQueue(q).then(() => sendResponse && sendResponse({ ok: true, queued: true }));
      });
    });
    return true;
  }

  // Popup: info queue
  if (msg.type === "AJ_GET_QUEUE_INFO") {
    getQueue().then(q => sendResponse({ length: q.length }));
    return true;
  }

  // Popup: meta ruleset
  if (msg.type === "AJ_GET_RULESET_META") {
    getRulesMeta().then(meta => sendResponse({ meta }));
    return true;
  }

  // Popup: settings changed (propagate + auto-refresh if blocking enabled)
  if (msg.type === "AJ_SETTINGS_CHANGED") {
    // Auto-refresh semua tab jika blocking baru diaktifkan
    if (msg.blockingEnabled && msg.consentGiven) {
      chrome.tabs.query({}, (tabs) => {
        tabs.forEach(tab => {
          if (tab.url && !tab.url.startsWith("chrome://") && !tab.url.startsWith("chrome-extension://")) {
            chrome.tabs.reload(tab.id);
          }
        });
      });
    }
    sendResponse && sendResponse({ ok: true, refreshed: msg.blockingEnabled });
    return;
  }

  // Popup: flush upload (manual ke server)
  if (msg.type === "AJ_FORCE_FLUSH_UPLOAD") {
    chrome.storage.sync.get({ consentGiven: false }, async ({ consentGiven }) => {
      if (!consentGiven) {
        sendResponse && sendResponse({ ok: false, reason: "no_consent" });
        return;
      }

      const queue = await getQueue();
      if (!queue.length) {
        sendResponse && sendResponse({ ok: true, empty: true, uploaded: 0 });
        return;
      }

      // Jika SERVER_BASE_URL diset, kirim ke server /collect
      if (SERVER_BASE_URL) {
        try {
          const uploaded = queue.length;

          // 1) kirim kandidat ke /collect
          const respCollect = await fetch(`${SERVER_BASE_URL}/collect`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ entries: queue })
          });
          const jsonCollect = await respCollect.json().catch(() => ({}));

          // 2) opsional: trigger /admin/flush supaya server langsung
          //    memanggil OpenAI dan update rules.json
          let jsonFlush = null;
          if (ADMIN_TOKEN_DEV) {
            const respFlush = await fetch(`${SERVER_BASE_URL}/admin/flush`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-admin-token": ADMIN_TOKEN_DEV
              },
              body: JSON.stringify({ batchSize: uploaded })
            });
            jsonFlush = await respFlush.json().catch(() => ({}));
          }

          // 3) kosongkan antrean di extension
          await setQueue([]);

          sendResponse &&
            sendResponse({
              ok: true,
              uploaded,
              server: {
                collect: jsonCollect,
                flush: jsonFlush
              }
            });
        } catch (e) {
          sendResponse &&
            sendResponse({ ok: false, reason: "upload_failed", error: String(e) });
        }
      } else {
        // Tanpa server: tetap kosongkan antrean (simulasi lokal)
        await setQueue([]);
        sendResponse &&
          sendResponse({ ok: true, uploaded: queue.length, simulated: true });
      }
    });
    return true;
  }


  // Popup: pull rules (manual)
  if (msg.type === "AJ_FORCE_PULL_RULES") {
    (async () => {
      let hosts = [];
      let version = "-";
      try {
        if (SERVER_BASE_URL) {
          const meta = await getRulesMeta();
          const resp = await fetch(`${SERVER_BASE_URL}/rules/latest`, {
            headers: meta.etag ? { "If-None-Match": meta.etag } : {}
          });

          if (resp.status === 304) {
            sendResponse && sendResponse({ ok: true, unchanged: true, version: meta.version });
            return;
          }

          const etag = resp.headers.get("ETag") || "";
          const json = await resp.json();
          hosts = Array.isArray(json.hosts) ? json.hosts : [];
          version = json.version || new Date().toISOString().slice(0, 10);

          const added = await replaceDynamicRulesFromHosts(hosts);
          await setRulesMeta({ version, etag, updatedAt: Date.now() });
          sendResponse && sendResponse({ ok: true, updated: true, added, version });
          return;
        } else {
          // Fallback lokal: baca rules.json di paket ekstensi
          const url = chrome.runtime.getURL("rules.json");
          const resp = await fetch(url);
          const json = await resp.json();
          // dukung 2 bentuk: {hosts:[...]} atau {rules:[...]} — di sini kita olah hosts saja untuk dynamic
          if (Array.isArray(json.hosts)) {
            hosts = json.hosts.map(h => String(h).toLowerCase());
            const added = await replaceDynamicRulesFromHosts(hosts);
            version = json.version || "local";
            await setRulesMeta({ version, etag: "", updatedAt: Date.now() });
            sendResponse && sendResponse({ ok: true, updated: true, added, version });
          } else {
            // kalau tidak ada hosts, tetap set meta supaya UI tidak kosong
            version = json.version || "local";
            await setRulesMeta({ version, etag: "", updatedAt: Date.now() });
            sendResponse && sendResponse({ ok: true, updated: false, version });
          }
          return;
        }
      } catch (e) {
        sendResponse && sendResponse({ ok: false, error: String(e) });
        return;
      }
    })();
    return true;
  }
});
