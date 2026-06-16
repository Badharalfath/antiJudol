// content.js
(() => {
  "use strict";

  const DEBUG = true;
  const log = (...a) => DEBUG && console.log("[AntiJudol]", ...a);

  // ===== Config dasar =====
  /**
   * Daftar domain yang diizinkan (allowlist).
   * @constant {string[]}
   */
  const allowDomains = [
    // Google
    "google.com", "google.co.id", "accounts.google.com", "mail.google.com",
    "drive.google.com", "docs.google.com", "youtube.com", "googleapis.com",
    "googleads.g.doubleclick.net", "doubleclick.net", "googlesyndication.com",
    "adservice.google.com", "googletagservices.com", "google-analytics.com",
    "gstatic.com", "googleusercontent.com",
    // Microsoft
    "microsoft.com", "live.com", "outlook.com", "office.com", "azure.com",
    "login.microsoftonline.com", "msn.com",
    // Social Media
    "facebook.com", "twitter.com", "instagram.com", "tiktok.com", "linkedin.com",
    // Lainnya
    "github.com", "stackoverflow.com", "amazon.com", "wikipedia.org",
    "apple.com", "icloud.com"
  ];

  // ===== Media Player whitelist — JANGAN blokir domain ini =====
  /**
   * Daftar domain media player yang tidak boleh diblokir agar video tetap bisa diputar.
   * @constant {string[]}
   */
  const mediaPlayerDomains = [
    // Video hosting umum
    "youtube.com", "youtu.be", "dailymotion.com", "vimeo.com",
    "ok.ru", "vk.com", "archive.org", "videa.hu",
    // Streaming/embed player populer di situs anime
    "mp4upload.com", "streamtape.com", "filemoon.sx", "filemoon.to",
    "doodstream.com", "dood.to", "dood.wf", "dood.watch",
    "mega.nz", "mega.co.nz", "streamable.com",
    "krakenfiles.com", "mediafire.com",
    "rumble.com", "odysee.com",
    // CDN video player
    "jwpcdn.com", "jwplayer.com", "videojs.com", "plyr.io",
    "cdn.plyr.io", "cdnjs.cloudflare.com",
    // Embed player khas anime
    "blogger.com", "blogspot.com",
    "drive.google.com", "docs.google.com",
    // Player iframe umum
    "player.vimeo.com", "www.youtube.com",
    // Disqus (comment system)
    "disqus.com", "disquscdn.com"
  ];

  function isMediaPlayerDomain(hostname) {
    if (!hostname) return false;
    const h = hostname.toLowerCase();
    return mediaPlayerDomains.some(d => h === d || h.endsWith('.' + d));
  }

  function isMediaPlayerElement(el) {
    if (!el) return false;
    // Cek apakah elemen itu sendiri adalah media player
    const tag = el.tagName;
    if (tag === 'IFRAME' || tag === 'VIDEO' || tag === 'EMBED' || tag === 'OBJECT') {
      const src = el.src || el.getAttribute('data-src') || el.getAttribute('data-lazy-src') || '';
      const u = safeUrl(src);
      if (u && isMediaPlayerDomain(u.hostname)) return true;
    }
    // Cek apakah container berisi media player
    const mediaChildren = el.querySelectorAll && el.querySelectorAll('iframe, video, embed, object');
    if (mediaChildren && mediaChildren.length > 0) {
      for (const mc of mediaChildren) {
        const src = mc.src || mc.getAttribute('data-src') || '';
        const u = safeUrl(src);
        if (u && isMediaPlayerDomain(u.hostname)) return true;
        // Video element tanpa src (menggunakan source child) juga media player
        if (mc.tagName === 'VIDEO') return true;
      }
    }
    return false;
  }

  // Fungsi untuk cek apakah hostname trusted
  function isTrustedDomain(hostname) {
    if (!hostname) return false;
    const h = hostname.toLowerCase();
    return allowDomains.some(d => h === d || h.endsWith('.' + d));
  }

  /**
   * Daftar kata kunci (keywords) yang mengindikasikan konten judi.
   * @constant {string[]}
   */
  const badKeywords = [
    // Kata kunci umum judi
    "slot", "judi", "casino", "kasino", "togel", "toto", "sbobet",
    "maxwin", "gacor", "rtp", "jackpot", "scatter", "slot88", "slot777",
    "303", "4d", "parlay", "bonus new member", "new member", "garansi kekalahan", "max win",
    // Kata kunci tambahan dari analisis situs
    "hero388", "388hero", "bandarxl", "emas5000", "qqsawer", "flokitoto",
    "hokijp", "tokped777", "wongsobet", "mambawin", "damaibet", "indo666",
    "pentaslot", "kaikoslot", "rusia777", "ratu89", "arab777", "cina777",
    "gaza88", "ketuaslot", "ketuagacor", "galaxy77", "vitatoto", "sabangbet",
    "setiatoto", "sibukslot", "mazdabet", "sabangjitu", "sibukwin", "dorawin",
    "asian4d", "gelutbos", "papa303", "judi89",
    // Pola URL judi (lebih spesifik)
    "safest.com", "vvip", "gbo338"
  ];

  const badTld = [".bet", ".cam", ".ink", ".fun", ".vip", ".xyz", ".online", ".live", ".site", ".shop", ".biz", ".space"];

  const shortenerDomains = [
    "rebrand.ly", "bit.ly", "tinyurl.com", "cutt.ly", "gg.gg", "s.id", "adf.ly", "linktr.ee",
    // Shortener tambahan dari analisis
    "t.ly", "lae.onl", "heylink.me", "heylink.cam", "linkgw.me", "cepaturl.com",
    "infodomain.space", "pastibagus.com", "server-x7.xyz", "happylink.pro", "linkmasuk.vip"
  ];

  // Pattern domain judi yang diketahui
  const badDomainPatterns = [
    /redirect.*safest/i,
    /masuk\d+\.redirect/i,
    /register.*hero/i,
    /\d{3}hero/i,
    /hero\d{3}/i,
    /slot\d+/i,
    /toto\d+/i,
    /jp\d+/i,
    /win\d+/i,
    /bet\d+/i
  ];

  // Known redirect domains — domain yang terlihat "bersih" tapi redirect ke judi
  const knownRedirectDomains = [
    "stkawaii.com", "animein.link",
    "gelutbetearth.com", "menujupenta.site", "akseskaiko.cam",
    "terbangrusia.site", "vpn89.site", "orangarab.fun",
    "bergurukecina.fun", "joiboy.ink", "akainu.ink",
    "linkmasuk.vip", "server-x7.xyz",
    // Ad network domains (popup/overlay injectors)
    "congerstunish.com", "disableclick.xyz", "pushprofit.net",
    "juicyads.com", "exoclick.com", "trafficjunky.net"
  ];

  const adContainerPattern = /(iklan|ads?|ad-|advert|sponsor|banner|promo|slot|casino|judi|bet|kln|blox)/i;

  const commonBannerSizes = [
    [728, 90], [300, 250], [320, 100], [320, 50], [468, 60], [970, 250], [160, 600], [200, 200], [420, 70], [570, 90], [550, 90], [180, 150]
  ];

  // ===== Util =====
  /**
   * Membuat objek URL yang aman dari string, menangani error parsing.
   * @param {string} str - String URL.
   * @returns {URL|null} Objek URL atau null jika invalid.
   */
  function isAllowed(urlStr) {
    const u = safeUrl(urlStr); if (!u) return false;
    return allowDomains.some(d => u.hostname.endsWith(d));
  }
  function hasBadKeyword(text) {
    const t = (text || "").toLowerCase();
    return badKeywords.some(k => t.includes(k));
  }
  function isBadTldUrl(urlStr) {
    const u = safeUrl(urlStr); if (!u) return false;
    const host = u.hostname.toLowerCase();
    return badTld.some(t => host.endsWith(t));
  }
  function isShortener(urlStr) {
    const u = safeUrl(urlStr); if (!u) return false;
    const host = u.hostname.toLowerCase();
    return shortenerDomains.some(d => host === d || host.endsWith("." + d));
  }
  function isKnownRedirect(urlStr) {
    const u = safeUrl(urlStr); if (!u) return false;
    const host = u.hostname.toLowerCase();
    return knownRedirectDomains.some(d => host === d || host.endsWith("." + d));
  }
  function inAdLikeContainer(el) {
    let cur = el, depth = 0;
    while (cur && depth < 5) {
      const mark = ((cur.className || "") + " " + (cur.id || "")).toLowerCase();
      if (adContainerPattern.test(mark)) return true;
      cur = cur.parentElement; depth++;
    }
    return false;
  }

  // ===== Skoring =====
  /**
   * Menghitung skor URL berdasarkan keyword, TLD, dan pattern.
   * @param {string} urlStr - URL string.
   * @returns {number} Skor kecurigaan (makin tinggi makin curiga).
   */
  function scoreUrl(urlStr) {
    if (!urlStr) return 0;
    let s = 0; const lower = urlStr.toLowerCase();
    if (hasBadKeyword(lower)) s += 3;
    if (isBadTldUrl(urlStr)) s += 2;
    if (isKnownRedirect(urlStr)) s += 5; // Langsung blokir known redirect
    const u = safeUrl(urlStr);
    if (u) {
      if (/[0-9]{2,}/.test(u.hostname)) s += 1;
      if (isShortener(urlStr)) s += 2;
    }
    return s;
  }
  function scoreText(text) { return hasBadKeyword(text) ? 4 : 0; }
  function scoreBannerShape(anchor) {
    let s = 0;
    if (!anchor || anchor.tagName !== "A") return 0;
    const img = anchor.querySelector("img"); if (!img) return 0;
    if (anchor.childElementCount === 1) s += 1;

    const w = img.width || img.naturalWidth || 0;
    const h = img.height || img.naturalHeight || 0;

    if (w && h) {
      if (commonBannerSizes.some(([cw, ch]) => Math.abs(w - cw) <= 40 && Math.abs(h - ch) <= 40)) s += 2;
      const vw = window.innerWidth || document.documentElement.clientWidth || 0;
      if (vw && w > 0.6 * vw && h < 200) s += 1;
    }
    if (/\.gif($|\?)/i.test(img.src || "")) s += 1;
    return s;
  }
  function scoreContext(anchor) {
    let s = 0;
    const parent = anchor.parentElement; if (!parent) return 0;
    const ctxText = (parent.innerText || "").slice(0, 400);
    s += scoreText(ctxText);

    const mark = (parent.className + " " + parent.id).toLowerCase();
    if (adContainerPattern.test(mark)) s += 2;

    if (adContainerPattern.test(mark)) {
      const imgs = parent.querySelectorAll("a img");
      if (imgs.length >= 2) s += 1;
    }
    return s;
  }
  function scoreMeta(anchor) {
    let s = 0;
    const rel = (anchor.getAttribute("rel") || "").toLowerCase();
    if (anchor.target === "_blank" && /nofollow/.test(rel) && /external/.test(rel)) s += 1;
    const href = anchor.href || "";
    if (href && isShortener(href) && inAdLikeContainer(anchor)) s += 3;
    return s;
  }

  // ===== Report ke background =====
  /**
   * Mengirim laporan elemen mencurigakan ke background script.
   * @param {HTMLElement} anchor - Elemen anchor yang dicurigai.
   * @param {number} score - Skor kecurigaan yang dihitung.
   */
  function reportSuspicious(anchor, score) {
    try {
      const img = anchor.querySelector("img");
      const href = anchor.href || "";
      const u = safeUrl(href);
      const container =
        anchor.closest("[class*='iklan'], [id*='iklan'], [class*='ads'], [id*='ads']") ||
        anchor.parentElement;

      chrome.runtime.sendMessage({
        type: "antiJudol_suspicious",
        payload: {
          pageHost: location.hostname,
          pageUrl: location.href,
          linkHost: u ? u.hostname : null,
          linkHref: href,
          linkText: (anchor.textContent || "").trim().slice(0, 120),
          imgAlt: img ? (img.alt || "").slice(0, 120) : null,
          containerClass: container ? (container.className || "").slice(0, 200) : null,
          containerId: container ? (container.id || "") : null,
          score
        }
      });
    } catch { }
  }

  // ===== Deteksi utama =====
  /**
   * Menentukan apakah elemen anchor kemungkinan besar adalah iklan judi.
   * @param {HTMLElement} anchor - Elemen yang diperiksa.
   * @returns {boolean} True jika dianggap iklan judi.
   */
  function isLikelyGamblingAd(anchor) {
    if (!anchor || anchor.dataset.antiJudolChecked === "1") return false;
    anchor.dataset.antiJudolChecked = "1";

    const img = anchor.querySelector("img");
    const mainUrl = anchor.href || (img && img.src) || "";
    if (!mainUrl) return false;

    if (isAllowed(mainUrl)) return false;

    let score = 0;
    score += scoreUrl(mainUrl);
    score += scoreText(anchor.textContent || "");
    if (img) {
      score += scoreText(img.alt || "");
      score += scoreText(img.title || "");
    }
    score += scoreBannerShape(anchor);
    score += scoreContext(anchor);
    score += scoreMeta(anchor);

    if (inAdLikeContainer(anchor)) {
      const u = safeUrl(mainUrl);
      if (u && u.hostname !== location.hostname && !isAllowed(mainUrl)) score += 2;
    }

    const BLOCK_THRESHOLD = 5;
    const SUSPICIOUS_MIN = 3;

    if (score >= SUSPICIOUS_MIN && score < BLOCK_THRESHOLD) {
      reportSuspicious(anchor, score);
    }

    return score >= BLOCK_THRESHOLD;
  }

  // ===== Hiding =====
  /**
   * Menyembunyikan elemen dari tampilan (display: none).
   * @param {HTMLElement} el - Elemen yang akan disembunyikan.
   */
  function hideElement(el) {
    if (!el) return;
    el.style.setProperty("display", "none", "important");
    el.style.setProperty("visibility", "hidden", "important");
  }

  // Cek apakah elemen berada di dalam area video player
  const videoPlayerSelectors = [
    '.video-content', '#embed_holder', '.player-embed', '#pembed',
    '.megavid', '.lowvid', '.highvid', '[class*="player"]'
  ];
  function isInsideVideoPlayer(el) {
    if (!el) return false;
    return videoPlayerSelectors.some(sel => el.closest(sel));
  }

  /**
   * Melakukan pemindaian satu kali pada root element (document atau node baru).
   * @param {HTMLElement|Document} root - Root element untuk mulai scan.
   */
  function scanOnce(root) {
    const t0 = performance.now();
    const scope = root || document;
    const anchors = scope.querySelectorAll("a");
    let blockedCount = 0;

    anchors.forEach(a => {
      try {
        if (isLikelyGamblingAd(a)) {
          const container =
            a.closest("[class*='iklan'], [id*='iklan'], [class*='ads'], [id*='ads']") ||
            a.closest("div") || a;
          // PENTING: Jangan hide container yang berisi media player!
          if (isMediaPlayerElement(container) || isInsideVideoPlayer(container)) {
            log("Skipping hide — inside video player area:", a.href);
            // Hanya hide link iklan saja, bukan container
            hideElement(a);
            blockedCount++;
          } else {
            log("Blocking suspected gambling ad:", a.href || a.innerText);
            hideElement(container);
            blockedCount++;
          }
        }
      } catch (e) {
        DEBUG && console.warn("[AntiJudol] scan error", e);
      }
    });

    const t1 = performance.now();
    const duration = (t1 - t0).toFixed(2);
    if (anchors.length > 0) {
      console.log(`[AntiJudol Stats] Scanned: ${anchors.length} links | Blocked: ${blockedCount} | Time: ${duration} ms`);
    }
  }

  // ===== Deteksi dan blokir popup element (bukan window.open) =====
  /**
   * Mendeteksi dan menyembunyikan elemen popup/overlay judi yang lazim muncul di situs streaming.
   * Menangani popup builder WordPress, teaser, dan IDLIX-specific ads.
   */
  function hideGamblingPopupElements() {
    // Selector untuk popup-builder WordPress dan overlay serupa
    const popupSelectors = [
      '.sgpb-popup-builder-content',
      '.sgpb-main-popup-data-container',
      '[class*="sgpb-"]',
      '[class*="popup-builder"]',
      '.sg-popup-content',
      '.popup-overlay',
      '.modal-overlay'
    ];

    // Teaser selectors — khusus, perlu dicek BUKAN di dalam video player
    const teaserSelectors = ['[id*="teaser"]', '[class*="teaser"]'];

    popupSelectors.forEach(sel => {
      document.querySelectorAll(sel).forEach(el => {
        // Cek apakah popup ini mengandung konten judi
        const html = el.innerHTML.toLowerCase();
        const hasGamblingContent = badKeywords.some(k => html.includes(k)) ||
          html.includes('slot') || html.includes('casino') || html.includes('togel') ||
          html.includes('register') || html.includes('daftar');

        if (hasGamblingContent) {
          el.style.display = 'none';
          el.style.visibility = 'hidden';
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          el.remove();
          console.log('[AntiJudol] Popup element hidden:', sel);
        }
      });
    });

    // Handle teaser elements — SKIP jika di dalam video player area
    teaserSelectors.forEach(sel => {
      document.querySelectorAll(sel).forEach(el => {
        // JANGAN hapus teaser yang berada di dalam video player!
        if (isInsideVideoPlayer(el)) {
          log("Skipping teaser inside video player:", el.id || el.className);
          return;
        }
        const html = el.innerHTML.toLowerCase();
        const hasGamblingContent = badKeywords.some(k => html.includes(k)) ||
          html.includes('slot') || html.includes('casino') || html.includes('togel') ||
          html.includes('register') || html.includes('daftar');
        if (hasGamblingContent) {
          el.style.display = 'none';
          el.style.visibility = 'hidden';
          el.remove();
          console.log('[AntiJudol] Teaser popup hidden:', sel);
        }
      });
    });

    // Hapus ad overlay di dalam video player (#overplay) tanpa menghapus player
    document.querySelectorAll('#overplay').forEach(el => {
      const html = el.innerHTML.toLowerCase();
      if (badKeywords.some(k => html.includes(k))) {
        el.style.display = 'none';
        console.log('[AntiJudol] Video ad overlay hidden: #overplay');
      }
    });

    // ===== IDLIX-specific ad blocking =====
    // 1. Banner iklan di area player (.asgdc berisi gambar QQ288 dll)
    document.querySelectorAll('.asgdc').forEach(el => {
      el.style.setProperty('display', 'none', 'important');
      console.log('[AntiJudol] IDLIX player banner ad hidden: .asgdc');
    });

    // 2. Kolom iklan rebrand.ly (.batmangcolumn, .kalongcolumn di luar video)
    document.querySelectorAll('.batmangcolumn a[href*="rebrand.ly"], .kalongcolumn a[href*="rebrand.ly"]').forEach(el => {
      const container = el.closest('.batmangcolumn') || el.closest('.kalongcolumn') || el.closest('.kalongrow') || el;
      container.style.setProperty('display', 'none', 'important');
      console.log('[AntiJudol] IDLIX rebrand.ly ad hidden');
    });

    // 3. Module ad containers (sudah punya display:none tapi kadang di-override)
    document.querySelectorAll('.module_home_ads, .module_single_ads').forEach(el => {
      el.style.setProperty('display', 'none', 'important');
      el.style.setProperty('visibility', 'hidden', 'important');
      el.style.setProperty('height', '0', 'important');
      el.style.setProperty('overflow', 'hidden', 'important');
    });

    // 4. Blokir script dari ad network yang diketahui
    document.querySelectorAll('script[src*="congerstunish.com"], script[src*="disableclick"], script[src*="pushprofit"]').forEach(el => {
      el.remove();
      console.log('[AntiJudol] Ad network script removed:', el.src);
    });

    // 5. Sembunyikan ads yang muncul dari SweetAlert/swal modal (sering dipakai untuk iklan)
    document.querySelectorAll('.swal-overlay').forEach(el => {
      const html = el.innerHTML.toLowerCase();
      if (badKeywords.some(k => html.includes(k)) || html.includes('rebrand.ly') || html.includes('qq288') || html.includes('qq101')) {
        el.style.setProperty('display', 'none', 'important');
        el.remove();
        console.log('[AntiJudol] SweetAlert gambling ad removed');
      }
    });

    // Juga sembunyikan overlay/shadow popup
    document.querySelectorAll('.sgpb-popup-overlay').forEach(el => {
      if (el) {
        el.style.display = 'none';
        el.remove();
      }
    });
  }

  // ===== Video Pre-roll Ad Blocker (IDLIX-style) =====
  // Deteksi dan auto-skip iklan video judol yang muncul sebelum video utama
  /**
   * Mengaktifkan observer khusus untuk memblokir iklan video pre-roll (iklan sebelum video utama)
   * dan mengklik tombol "Skip Ad" secara otomatis.
   */
  function blockVideoPrerollAds() {
    const prerollObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== 1) continue;

          // Cari tombol skip ad
          const skipBtns = node.querySelectorAll
            ? [
              ...node.querySelectorAll('[class*="skip"], [id*="skip"], button[class*="skip"], .vast-skip-button, .videoAdUiSkipButton, .ytp-ad-skip-button, [data-skip], .skip-ad, .skip-btn, .skipButton'),
              // Juga cek node itu sendiri
              ...(node.matches && node.matches('[class*="skip"], [id*="skip"]') ? [node] : [])
            ]
            : [];

          skipBtns.forEach(btn => {
            console.log('[AntiJudol] Auto-clicking skip ad button:', btn.className || btn.id);
            btn.click();
          });

          // Cari ad overlay di dalam player
          const adOverlays = node.querySelectorAll
            ? node.querySelectorAll('[class*="ad-overlay"], [class*="vast"], [class*="preroll"], [id*="preroll"], [class*="ad-container"], [class*="video-ad"], .ima-ad-container')
            : [];

          adOverlays.forEach(overlay => {
            const html = (overlay.innerHTML || '').toLowerCase();
            if (badKeywords.some(k => html.includes(k)) || html.includes('rebrand.ly') || html.includes('qq')) {
              overlay.style.setProperty('display', 'none', 'important');
              console.log('[AntiJudol] Video ad overlay hidden:', overlay.className);
            }
          });

          // Deteksi gambar iklan judol yang muncul di tengah layar (overlay image)
          if (node.tagName === 'IMG' || (node.querySelectorAll && node.querySelector('img'))) {
            const imgs = node.tagName === 'IMG' ? [node] : [...node.querySelectorAll('img')];
            imgs.forEach(img => {
              const src = (img.src || '').toLowerCase();
              const alt = (img.alt || '').toLowerCase();
              if (src.includes('gif-ads') || src.includes('ads-') || alt.match(/qq\d+/i) ||
                badKeywords.some(k => alt.includes(k) || src.includes(k))) {
                const container = img.closest('a') || img.closest('div') || img;
                container.style.setProperty('display', 'none', 'important');
                console.log('[AntiJudol] Gambling image ad hidden:', src.substring(0, 80));
              }
            });
          }
        }
      }
    });

    // Observe area player secara khusus
    const playerTargets = [
      document.getElementById('playcontainer'),
      document.getElementById('dooplay_player_response'),
      document.getElementById('dooplay_player_big_content'),
      document.querySelector('.dooplay_player')
    ].filter(Boolean);

    if (playerTargets.length > 0) {
      playerTargets.forEach(target => {
        prerollObserver.observe(target, { childList: true, subtree: true });
      });
      console.log('[AntiJudol] Video preroll ad blocker active on', playerTargets.length, 'player elements');
    } else {
      // Fallback: observe body jika player belum ada
      prerollObserver.observe(document.body, { childList: true, subtree: true });
      console.log('[AntiJudol] Video preroll ad blocker active on body (player not found yet)');
    }

    // Juga interval untuk auto-skip yang mungkin terlewat oleh observer
    setInterval(() => {
      document.querySelectorAll('.vast-skip-button, .videoAdUiSkipButton, .ytp-ad-skip-button, [class*="skip-ad"], .skip-btn, .skipButton, [class*="vast"] [class*="skip"]').forEach(btn => {
        if (btn.offsetParent !== null) { // Visible
          console.log('[AntiJudol] Auto-skip (interval):', btn.className);
          btn.click();
        }
      });
    }, 1000);
  }

  // Jalankan saat DOM berubah
  function observePopupElements() {
    const popupObserver = new MutationObserver(() => {
      hideGamblingPopupElements();
    });

    if (document.documentElement) {
      popupObserver.observe(document.documentElement, {
        childList: true,
        subtree: true
      });
    }

    // Jalankan sekali juga
    hideGamblingPopupElements();

    // Aktifkan video preroll ad blocker
    blockVideoPrerollAds();
  }

  // ===== Observer =====
  let ajObserverInitialized = false;
  function initAntiJudol() {
    if (ajObserverInitialized) return;
    ajObserverInitialized = true;

    // Mulai observe popup elements
    observePopupElements();

    scanOnce(document);

    const observer = new MutationObserver(muts => {
      for (const m of muts) {
        m.addedNodes.forEach(n => {
          if (n.nodeType === 1) scanOnce(n);
        });
      }
    });
    observer.observe(document.documentElement || document.body, { childList: true, subtree: true });
    window.ajMutationObserver = observer;
    log("AntiJudol initialized");
  }

  // ===== Patch pop-up & redirect blocking (ENHANCED) =====
  /**
   * Menyuntikkan script ke halaman (page-level injection) untuk menimpa fungsi window.open,
   * alert, dan event listener guna mencegah popup judi yang agresif.
   */
  function injectPagePatch() {
    if (window.ajPopupPatched) return;
    window.ajPopupPatched = true;

    const code = `
      (function() {
        try {
          const badKeywords = ${JSON.stringify(badKeywords)};
          const badTld = ${JSON.stringify(badTld)};
          const shortenerDomains = ${JSON.stringify(shortenerDomains)};
          const knownRedirectDomains = ${JSON.stringify(knownRedirectDomains)};
          const badDomainPatterns = [
            /redirect.*safest/i,
            /masuk\\d+\\.redirect/i,
            /register.*hero/i,
            /\\d{3}hero/i,
            /hero\\d{3}/i,
            /slot\\d+/i,
            /toto\\d+/i,
            /jp\\d+/i,
            /win\\d+/i,
            /bet\\d+/i,
            /bandar/i,
            /gacor/i,
            /maxwin/i
          ];

          // Domain terpercaya yang tidak perlu diblokir
          const trustedDomains = [
            "google.com", "google.co.id", "youtube.com", "facebook.com",
            "twitter.com", "instagram.com", "tiktok.com", "linkedin.com",
            "github.com", "stackoverflow.com", "wikipedia.org",
            "microsoft.com", "apple.com", "amazon.com"
          ];

          // Media player domains yang TIDAK boleh diblokir
          const mediaPlayerDomains = [
            "youtube.com", "youtu.be", "dailymotion.com", "vimeo.com",
            "ok.ru", "vk.com", "archive.org",
            "mp4upload.com", "streamtape.com", "filemoon.sx", "filemoon.to",
            "doodstream.com", "dood.to", "dood.wf", "dood.watch",
            "mega.nz", "streamable.com", "rumble.com", "odysee.com",
            "blogger.com", "blogspot.com", "drive.google.com",
            "disqus.com", "disquscdn.com"
          ];

          function safeUrl(u) { try { return new URL(u, location.href); } catch { return null; } }
          function isTrusted(uStr) {
            const u = safeUrl(uStr); if (!u) return false;
            const h = u.hostname.toLowerCase();
            return trustedDomains.some(d => h === d || h.endsWith("." + d));
          }
          function isMediaPlayer(uStr) {
            const u = safeUrl(uStr); if (!u) return false;
            const h = u.hostname.toLowerCase();
            return mediaPlayerDomains.some(d => h === d || h.endsWith("." + d));
          }
          function isShortener(uStr) {
            const u = safeUrl(uStr); if (!u) return false;
            const h = u.hostname.toLowerCase();
            return shortenerDomains.some(d => h === d || h.endsWith("." + d));
          }
          function isKnownRedirect(uStr) {
            const u = safeUrl(uStr); if (!u) return false;
            const h = u.hostname.toLowerCase();
            return knownRedirectDomains.some(d => h === d || h.endsWith("." + d));
          }
          function isGamblingUrl(uStr) {
            if (!uStr) return false;
            // Jangan blokir navigasi ke domain sendiri
            try {
              const u = new URL(uStr, location.href);
              if (u.hostname === location.hostname) return false;
            } catch {}
            // Jangan blokir domain terpercaya & media player
            if (isTrusted(uStr)) return false;
            if (isMediaPlayer(uStr)) return false;
            // Langsung blokir known redirect domains
            if (isKnownRedirect(uStr)) return true;
            const t = uStr.toLowerCase();
            if (badKeywords.some(k => t.includes(k))) return true;
            if (badDomainPatterns.some(p => p.test(t))) return true;
            const u = safeUrl(uStr); if (!u) return false;
            const host = u.hostname.toLowerCase();
            if (badTld.some(tld => host.endsWith(tld))) return true;
            if (isShortener(uStr)) return true;
            return false;
          }

          // ===== 1. Block window.open (ADBLOCKER STYLE) =====
          const originalOpen = window.open;
          let __ajInBodyClick = false; // flag: apakah sedang dalam body/document click
          let __ajPlayerClickGuard = false; // flag: blokir semua popup setelah klik player

          // Ad network domains — blokir popup ke domain ini tanpa syarat
          const adNetworkDomains = [
            "congerstunish.com", "disableclick.xyz", "pushprofit.net",
            "juicyads.com", "exoclick.com", "exosrv.com", "trafficjunky.net",
            "popads.net", "popcash.net", "propellerads.com", "propellerclick.com",
            "hilltopads.net", "hilltopads.com", "a-ads.com", "ad-maven.com",
            "admaven.com", "clickadu.com", "tsyndicate.com", "realsrv.com",
            "onclicktop.com", "onclickmax.com", "onclicksuper.com",
            "onclickmega.com", "onclickrev.com", "richads.com",
            "bidvertiser.com", "galaksion.com", "monetag.com",
            "adsterra.com", "adskeeper.com"
          ];

          function isAdNetwork(urlStr) {
            try {
              const u = new URL(urlStr, location.href);
              const h = u.hostname.toLowerCase();
              return adNetworkDomains.some(d => h === d || h.endsWith('.' + d));
            } catch { return false; }
          }

          window.open = function(url, ...rest) {
            // Blokir popup ke ad network tanpa syarat
            if (typeof url === "string" && isAdNetwork(url)) {
              console.log("[AntiJudol] Ad network popup blocked:", url);
              return null;
            }
            // Blokir SEMUA cross-origin popup saat player click guard aktif
            if (__ajPlayerClickGuard) {
              try {
                const u = new URL(url, location.href);
                if (u.hostname !== location.hostname) {
                  console.log("[AntiJudol] Player-click popup blocked:", url);
                  return null;
                }
              } catch {}
            }
            // Jika dipanggil dari body/document click handler → blokir SEMUA popup ke domain lain
            if (__ajInBodyClick) {
              try {
                const u = new URL(url, location.href);
                if (u.hostname !== location.hostname) {
                  console.log("[AntiJudol] Body-click popup blocked:", url);
                  return null;
                }
              } catch {}
            }
            // Cek gambling URL (untuk window.open di luar body click)
            if (typeof url === "string" && isGamblingUrl(url)) {
              console.log("[AntiJudol] Popup blocked:", url);
              return null;
            }
            return originalOpen.apply(window, [url, ...rest]);
          };

          // ===== 2. Intercept location.assign() & location.replace() =====
          const origAssign = location.assign.bind(location);
          const origReplace = location.replace.bind(location);

          location.assign = function(url) {
            if (typeof url === "string" && isGamblingUrl(url)) {
              console.log("[AntiJudol] location.assign blocked:", url);
              return;
            }
            return origAssign(url);
          };

          location.replace = function(url) {
            if (typeof url === "string" && isGamblingUrl(url)) {
              console.log("[AntiJudol] location.replace blocked:", url);
              return;
            }
            return origReplace(url);
          };

          // ===== 3. Intercept location.href setter =====
          try {
            const hrefDescriptor = Object.getOwnPropertyDescriptor(Location.prototype, 'href');
            if (hrefDescriptor && hrefDescriptor.set) {
              const origHrefSet = hrefDescriptor.set;
              Object.defineProperty(Location.prototype, 'href', {
                get: hrefDescriptor.get,
                set: function(val) {
                  if (typeof val === "string" && isGamblingUrl(val)) {
                    console.log("[AntiJudol] location.href setter blocked:", val);
                    return;
                  }
                  return origHrefSet.call(this, val);
                },
                configurable: true,
                enumerable: true
              });
            }
          } catch (e) {
            console.warn("[AntiJudol] Could not patch location.href setter:", e);
          }

          // ===== 4. Intercept jQuery click handlers (ADBLOCKER STYLE) =====
          function patchJQuery(jq) {
            if (!jq || !jq.fn) return;
            const origOn = jq.fn.on;
            jq.fn.on = function(events, selector, data, handler) {
              // Deteksi: $('body').click / $(document).click dengan window.open
              if (typeof events === 'string' && events.includes('click')) {
                const fn = handler || data || selector;
                if (typeof fn === 'function') {
                  const src = fn.toString().toLowerCase();
                  // Blokir jika: (a) dipasang di body/document DAN ada window.open
                  const target = this[0];
                  const isBodyOrDoc = target === document || target === document.body ||
                    target === document.documentElement;
                  if (isBodyOrDoc && src.includes('window.open')) {
                    console.log("[AntiJudol] jQuery body/doc click+popup blocked");
                    return this;
                  }
                  // (b) ada keyword judi + window.open
                  if (src.includes('window.open') && badKeywords.some(k => src.includes(k))) {
                    console.log("[AntiJudol] jQuery click handler blocked (gambling)");
                    return this;
                  }
                }
              }
              return origOn.apply(this, arguments);
            };
            const origClick = jq.fn.click;
            jq.fn.click = function(handler) {
              if (typeof handler === 'function') {
                const src = handler.toString().toLowerCase();
                const target = this[0];
                const isBodyOrDoc = target === document || target === document.body ||
                  target === document.documentElement;
                // Blokir body/doc click + window.open
                if (isBodyOrDoc && src.includes('window.open')) {
                  console.log("[AntiJudol] jQuery body click popup blocked");
                  return this;
                }
                if (src.includes('window.open') && badKeywords.some(k => src.includes(k))) {
                  console.log("[AntiJudol] jQuery click blocked (gambling)");
                  return this;
                }
              }
              return origClick.apply(this, arguments);
            };
          }
          // Patch jQuery sekarang dan juga pantau jika dimuat belakangan
          if (typeof jQuery !== 'undefined') patchJQuery(jQuery);
          if (typeof $ !== 'undefined' && $ !== jQuery) patchJQuery($);

          // ===== 5. Block addEventListener — body/doc click → popup =====
          const origAddEvent = EventTarget.prototype.addEventListener;
          EventTarget.prototype.addEventListener = function(type, listener, options) {
            if (type === 'click' && typeof listener === 'function') {
              const src = Function.prototype.toString.call(listener).toLowerCase();
              const isBodyOrDoc = this === document || this === document.body ||
                this === document.documentElement || this === window;

              // Adblocker-style: blokir click handler di body/doc yang ada window.open
              if (isBodyOrDoc && src.includes('window.open')) {
                console.log("[AntiJudol] Body/doc click listener with popup blocked");
                return;
              }

              // Blokir click handler dengan gambling patterns
              if (src.includes('window.open') || src.includes('location.href') ||
                  src.includes('location.replace') || src.includes('location.assign')) {
                if (badKeywords.some(k => src.includes(k))) {
                  console.log("[AntiJudol] Click listener blocked (gambling pattern)");
                  return;
                }
              }
            }
            return origAddEvent.call(this, type, listener, options);
          };

          // ===== 5b. Body click guard — track body click context =====
          document.addEventListener('click', function(e) {
            __ajInBodyClick = true;
            setTimeout(function() { __ajInBodyClick = false; }, 50);

            // ===== IDLIX-specific: fakeplayer click guard =====
            // Saat user klik area player (fakeplayer, playcontainer, dll),
            // blokir SEMUA cross-origin popup selama 3 detik
            const playerClick = e.target.closest(
              '#fakeplayer, #clickfakeplayer, #playcontainer, ' +
              '.dooplay_player, #dooplay_player_response, ' +
              '#dooplay_player_big_content, .play, .fakeplayer'
            );
            if (playerClick) {
              __ajPlayerClickGuard = true;
              console.log('[AntiJudol] Player click guard ACTIVE — blocking popups for 3s');
              setTimeout(function() {
                __ajPlayerClickGuard = false;
                console.log('[AntiJudol] Player click guard DEACTIVATED');
              }, 3000);
            }
          }, true);

          // ===== 6. Monitor history state changes =====
          let lastLocation = location.href;
          const checkRedirect = () => {
            if (location.href !== lastLocation) {
              if (isGamblingUrl(location.href)) {
                console.log("[AntiJudol] Redirect blocked:", location.href);
                history.back();
                return;
              }
              lastLocation = location.href;
            }
          };

          const origPushState = history.pushState;
          history.pushState = function(...args) {
            const url = args[2];
            if (typeof url === "string" && isGamblingUrl(url)) {
              console.log("[AntiJudol] pushState blocked:", url);
              return;
            }
            const result = origPushState.apply(this, args);
            checkRedirect();
            return result;
          };

          const origReplaceState = history.replaceState;
          history.replaceState = function(...args) {
            const url = args[2];
            if (typeof url === "string" && isGamblingUrl(url)) {
              console.log("[AntiJudol] replaceState blocked:", url);
              return;
            }
            const result = origReplaceState.apply(this, args);
            checkRedirect();
            return result;
          };

          // ===== 7. First-click protection & link click blocking =====
          let userClickCount = 0;
          const FIRST_CLICK_WATCH = 3;

          document.addEventListener("click", function(e) {
            userClickCount++;

            // Cek semua ancestor untuk link judi
            let target = e.target;
            while (target && target !== document) {
              if (target.tagName === "A" && target.href) {
                if (isGamblingUrl(target.href)) {
                  e.preventDefault();
                  e.stopPropagation();
                  e.stopImmediatePropagation();
                  console.log("[AntiJudol] Link click blocked:", target.href);
                  return false;
                }
              }
              target = target.parentElement;
            }

            // First-click protection: monitor klik awal untuk redirect tersembunyi
            if (userClickCount <= FIRST_CLICK_WATCH) {
              const clickedEl = e.target;
              const isNonLinkClick = !clickedEl.closest("a[href]");
              if (isNonLinkClick) {
                window.__ajClickGuard = true;
                setTimeout(() => { window.__ajClickGuard = false; }, 200);
              }
            }
          }, true);

          // ===== 8. Block delayed redirect via setTimeout =====
          const origSetTimeout = window.setTimeout;
          window.setTimeout = function(fn, delay, ...args) {
            if (typeof fn === "function" && delay <= 500) {
              const src = fn.toString().toLowerCase();
              if ((src.includes("location") || src.includes("window.open") || src.includes("navigate")) &&
                  badKeywords.some(k => src.includes(k))) {
                console.log("[AntiJudol] Delayed redirect blocked via setTimeout");
                return 0;
              }
            }
            return origSetTimeout.call(window, fn, delay, ...args);
          };

          // ===== 9. Block meta refresh & inline script redirect =====
          const redirectObserver = new MutationObserver((mutations) => {
            for (const m of mutations) {
              for (const node of m.addedNodes) {
                if (node.nodeType !== 1) continue;
                // Block meta refresh ke situs judi
                if (node.tagName === "META") {
                  const content = (node.getAttribute("content") || "").toLowerCase();
                  const httpEquiv = (node.getAttribute("http-equiv") || "").toLowerCase();
                  if (httpEquiv === "refresh" && isGamblingUrl(content)) {
                    node.remove();
                    console.log("[AntiJudol] Meta refresh blocked:", content);
                  }
                }
                // Block inline script yang mengandung redirect judi
                if (node.tagName === "SCRIPT" && !node.src) {
                  const txt = (node.textContent || "").toLowerCase();
                  if ((txt.includes("location.href") || txt.includes("location.replace") ||
                       txt.includes("location.assign") || txt.includes("window.open")) &&
                      badKeywords.some(k => txt.includes(k))) {
                    node.textContent = "";
                    console.log("[AntiJudol] Inline redirect script blocked");
                  }
                }
              }
            }
          });
          if (document.documentElement) {
            redirectObserver.observe(document.documentElement, { childList: true, subtree: true });
          }

        } catch (e) { console.warn("[AntiJudol] Patch error:", e); }
      })();
    `;
    const s = document.createElement("script");
    s.textContent = code;
    (document.documentElement || document.head || document.body).appendChild(s);
    s.remove();
    log("Popup & redirect patch injected (enhanced)");
  }

  // ===== State & wiring =====
  let AJ_SETTINGS = { consentGiven: false, blockingEnabled: false, popupBlockEnabled: false };

  // Skip ekstensi di domain trusted (Google, Microsoft, dll)
  const currentHostTrusted = isTrustedDomain(location.hostname);

  // PENTING: Injeksi popup blocking SEGERA tanpa menunggu storage
  // Tapi skip jika di domain trusted
  if (!currentHostTrusted) {
    injectPagePatch();
  }

  function applySettings() {
    // Skip pada domain trusted
    if (currentHostTrusted) return;

    if (AJ_SETTINGS.consentGiven && AJ_SETTINGS.blockingEnabled) {
      // Tunggu DOM siap untuk scanning elemen
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initAntiJudol);
      } else {
        initAntiJudol();
      }
    } else {
      if (window.ajMutationObserver) window.ajMutationObserver.disconnect();
      ajObserverInitialized = false;
    }
  }

  chrome.storage.sync.get(
    { consentGiven: false, blockingEnabled: false, popupBlockEnabled: false },
    s => { AJ_SETTINGS = s; applySettings(); }
  );

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "AJ_SETTINGS_CHANGED") {
      AJ_SETTINGS = {
        consentGiven: !!msg.consentGiven,
        blockingEnabled: !!msg.blockingEnabled,
        popupBlockEnabled: !!msg.popupBlockEnabled
      };
      applySettings();
    }
  });
})();

