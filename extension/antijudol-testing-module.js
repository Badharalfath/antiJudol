// ============================================
// ANTIJUDOL TESTING MODULE
// ============================================
// Tambahkan code ini DI AKHIR content.js (sebelum baris terakhir })(); )
// atau inject sebagai file terpisah di manifest.json

(function () {
  "use strict";

  // ============================================
  // KONFIGURASI TESTING
  // ============================================
  const TESTING_CONFIG = {
    enabled: true,  // Set false jika sudah selesai testing

    // Data website testing (ganti manual per website)
    websites: [
      { name: 'idlixku.com', expectedAds: 12 },
      { name: 'oploverz.you', expectedAds: 24 },
      { name: 'website3.com', expectedAds: 0 },  // Website tanpa iklan judi
      { name: 'website4.com', expectedAds: 0 },
      { name: 'website5.com', expectedAds: 0 },
      { name: 'website6.com', expectedAds: 0 }
    ],

    currentWebsiteIndex: 0,  // Ganti manual sesuai website yang ditest (0-5)
    currentIteration: 1,      // Auto-increment setiap selesai

    // CSV header untuk Excel
    csvHeader: 'Iterasi,Website,Links,Popups,HiddenAds,Scripts,VideoPreroll,Redirects,Total,Duration(ms),Timestamp\n'
  };

  // Get current website config
  function getCurrentWebsite() {
    return TESTING_CONFIG.websites[TESTING_CONFIG.currentWebsiteIndex];
  }

  // ============================================
  // METRICS TRACKER
  // ============================================
  const testMetrics = {
    iteration: TESTING_CONFIG.currentIteration,
    website: getCurrentWebsite().name,
    startTime: performance.now(),

    blocked: {
      links: 0,
      popups: 0,
      hiddenAds: 0,
      scripts: 0,
      videoPreroll: 0,
      redirects: 0,

      // Detail untuk debugging
      linksList: [],
      popupsList: [],
      scriptsList: []
    },

    duration: 0,
    timestamp: new Date().toISOString(),

    getTotalBlocked() {
      return this.blocked.links +
        this.blocked.popups +
        this.blocked.hiddenAds +
        this.blocked.scripts +
        this.blocked.videoPreroll +
        this.blocked.redirects;
    }
  };

  // ============================================
  // INTERCEPTOR - Hook ke fungsi blocking existing
  // ============================================

  // Hook console.log untuk menangkap blocking events
  const originalLog = console.log;
  console.log = function (...args) {
    if (!TESTING_CONFIG.enabled) {
      return originalLog.apply(console, args);
    }

    const message = args.join(' ');

    // Tangkap berbagai jenis blocking dari log
    if (message.includes('[AntiJudol]')) {

      // Link blocking
      if (message.includes('Blocking suspected gambling ad:')) {
        testMetrics.blocked.links++;
        const url = args[args.length - 1];
        testMetrics.blocked.linksList.push(url);
      }

      // Popup blocking
      else if (message.includes('Popup & redirect patch injected')) {
        testMetrics.blocked.popups++;
      }
      else if (message.includes('Popup element hidden:') ||
        message.includes('Teaser popup hidden:')) {
        testMetrics.blocked.popups++;
        testMetrics.blocked.popupsList.push(args[args.length - 1]);
      }

      // Hidden ads
      else if (message.includes('rebrand.ly ad hidden') ||
        message.includes('IDLIX')) {
        testMetrics.blocked.hiddenAds++;
      }
      else if (message.includes('player banner ad hidden')) {
        testMetrics.blocked.hiddenAds++;
      }

      // Script removal
      else if (message.includes('Ad network script removed:')) {
        testMetrics.blocked.scripts++;
        const scriptUrl = args[args.length - 1];
        testMetrics.blocked.scriptsList.push(scriptUrl);
      }

      // Video preroll
      else if (message.includes('Video ad overlay hidden:') ||
        message.includes('Auto-clicking skip ad button:')) {
        testMetrics.blocked.videoPreroll++;
      }

      // Redirects
      else if (message.includes('Redirect blocked:') ||
        message.includes('pushState blocked:') ||
        message.includes('replaceState blocked:')) {
        testMetrics.blocked.redirects++;
      }
    }

    // Call original log
    return originalLog.apply(console, args);
  };

  // ============================================
  // EXPORT FUNCTIONS
  // ============================================

  function generateCSVRow() {
    testMetrics.duration = (performance.now() - testMetrics.startTime).toFixed(2);
    testMetrics.timestamp = new Date().toLocaleString('id-ID');

    return [
      testMetrics.iteration,
      testMetrics.website,
      testMetrics.blocked.links,
      testMetrics.blocked.popups,
      testMetrics.blocked.hiddenAds,
      testMetrics.blocked.scripts,
      testMetrics.blocked.videoPreroll,
      testMetrics.blocked.redirects,
      testMetrics.getTotalBlocked(),
      testMetrics.duration,
      testMetrics.timestamp
    ].join(',');
  }

  function saveToLocalStorage() {
    const storageKey = 'antiJudol_testResults';
    let allData = localStorage.getItem(storageKey) || TESTING_CONFIG.csvHeader;

    allData += generateCSVRow() + '\n';
    localStorage.setItem(storageKey, allData);

    return allData;
  }

  function downloadCSV() {
    const csvData = saveToLocalStorage();
    const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.setAttribute('href', url);
    link.setAttribute('download', `AntiJudol_TestResults_${Date.now()}.csv`);
    link.style.visibility = 'hidden';

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        console.log('✅ Data copied to clipboard!');
      }).catch(err => {
        // Fallback untuk browser yang tidak support clipboard API
        fallbackCopy(text);
      });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    document.body.appendChild(textArea);
    textArea.select();
    try {
      document.execCommand('copy');
      console.log('✅ Data copied to clipboard (fallback)!');
    } catch (err) {
      console.error('❌ Failed to copy:', err);
    }
    document.body.removeChild(textArea);
  }

  // ============================================
  // TESTING COMMANDS (Global API)
  // ============================================

  window.antiJudolTest = {

    // Export hasil testing saat ini
    export: function () {
      const csvRow = generateCSVRow();
      saveToLocalStorage();
      copyToClipboard(csvRow);

      console.log('\n' + '='.repeat(70));
      console.log('📊 TEST RESULT EXPORTED - Iteration', testMetrics.iteration);
      console.log('='.repeat(70));
      console.log('Website:', testMetrics.website);
      console.log('Total Blocked:', testMetrics.getTotalBlocked());
      console.log('Duration:', testMetrics.duration, 'ms');
      console.log('\nBreakdown:');
      console.log('  - Links:', testMetrics.blocked.links);
      console.log('  - Popups:', testMetrics.blocked.popups);
      console.log('  - Hidden Ads:', testMetrics.blocked.hiddenAds);
      console.log('  - Scripts:', testMetrics.blocked.scripts);
      console.log('  - Video Preroll:', testMetrics.blocked.videoPreroll);
      console.log('  - Redirects:', testMetrics.blocked.redirects);
      console.log('='.repeat(70));
      console.log('✅ CSV row copied to clipboard!');
      console.log('📋 Paste to Excel, then run: antiJudolTest.next()');
      console.log('='.repeat(70) + '\n');
    },

    // Next iteration (auto-increment)
    next: function () {
      TESTING_CONFIG.currentIteration++;
      console.log('✅ Iteration set to:', TESTING_CONFIG.currentIteration);
      console.log('🔄 Reload page (F5) to test iteration', TESTING_CONFIG.currentIteration);
    },

    // Ganti website
    setWebsite: function (index) {
      if (index < 0 || index >= TESTING_CONFIG.websites.length) {
        console.error('❌ Invalid index. Available websites:');
        TESTING_CONFIG.websites.forEach((w, i) => {
          console.log(`  [${i}] ${w.name} (Expected: ${w.expectedAds} ads)`);
        });
        return;
      }

      TESTING_CONFIG.currentWebsiteIndex = index;
      TESTING_CONFIG.currentIteration = 1;
      const website = getCurrentWebsite();

      console.log('✅ Website set to:', website.name);
      console.log('   Expected ads:', website.expectedAds);
      console.log('   Iteration reset to: 1');
      console.log('🔄 Reload page to start testing');
    },

    // Lihat status saat ini
    status: function () {
      const website = getCurrentWebsite();
      console.log('\n' + '='.repeat(70));
      console.log('📊 CURRENT TEST STATUS');
      console.log('='.repeat(70));
      console.log('Website:', website.name, '(Expected:', website.expectedAds, 'ads)');
      console.log('Iteration:', testMetrics.iteration);
      console.log('Total Blocked so far:', testMetrics.getTotalBlocked());
      console.log('\nBreakdown:');
      console.log('  - Links:', testMetrics.blocked.links);
      console.log('  - Popups:', testMetrics.blocked.popups);
      console.log('  - Hidden Ads:', testMetrics.blocked.hiddenAds);
      console.log('  - Scripts:', testMetrics.blocked.scripts);
      console.log('  - Video Preroll:', testMetrics.blocked.videoPreroll);
      console.log('  - Redirects:', testMetrics.blocked.redirects);
      console.log('='.repeat(70) + '\n');
    },

    // Download semua data testing
    download: function () {
      downloadCSV();
      console.log('✅ CSV file downloaded!');
    },

    // Clear semua data testing
    clear: function () {
      if (confirm('Clear all test data from localStorage?')) {
        localStorage.removeItem('antiJudol_testResults');
        console.log('✅ Test data cleared!');
      }
    },

    // Help
    help: function () {
      console.log('\n' + '='.repeat(70));
      console.log('🎯 ANTIJUDOL TESTING COMMANDS');
      console.log('='.repeat(70));
      console.log('\nBasic Workflow:');
      console.log('  1. antiJudolTest.setWebsite(0)  - Set website to test');
      console.log('  2. Reload page (F5)');
      console.log('  3. Wait 3-5 seconds');
      console.log('  4. antiJudolTest.export()       - Export & copy result');
      console.log('  5. Paste to Excel (Ctrl+V)');
      console.log('  6. antiJudolTest.next()         - Next iteration');
      console.log('  7. Reload page (F5)');
      console.log('  8. Repeat step 3-7 for 10 iterations');
      console.log('  9. antiJudolTest.setWebsite(1)  - Next website');
      console.log(' 10. Repeat all');
      console.log('\nCommands:');
      console.log('  antiJudolTest.export()          - Export current test');
      console.log('  antiJudolTest.next()            - Next iteration');
      console.log('  antiJudolTest.setWebsite(n)     - Change website (0-5)');
      console.log('  antiJudolTest.status()          - Show current status');
      console.log('  antiJudolTest.download()        - Download CSV file');
      console.log('  antiJudolTest.clear()           - Clear all data');
      console.log('  antiJudolTest.help()            - Show this help');
      console.log('\nAvailable Websites:');
      TESTING_CONFIG.websites.forEach((w, i) => {
        console.log(`  [${i}] ${w.name} (Expected: ${w.expectedAds} ads)`);
      });
      console.log('='.repeat(70) + '\n');
    }
  };

  // ============================================
  // AUTO INIT
  // ============================================

  if (TESTING_CONFIG.enabled) {
    // Update iteration number dari localStorage
    const savedIteration = localStorage.getItem('antiJudol_currentIteration');
    if (savedIteration) {
      testMetrics.iteration = parseInt(savedIteration) || 1;
      TESTING_CONFIG.currentIteration = testMetrics.iteration;
    }

    // Auto-export setelah 3 detik page load
    window.addEventListener('load', () => {
      setTimeout(() => {
        console.log('\n' + '🎯'.repeat(35));
        console.log('TESTING MODE ACTIVE');
        console.log('Type: antiJudolTest.help() for commands');
        console.log('🎯'.repeat(35) + '\n');

        // Auto-show status
        antiJudolTest.status();

        console.log('⏰ Waiting 2 more seconds before auto-export...\n');

        // Auto-export after 2 more seconds (total 5 seconds after load)
        setTimeout(() => {
          antiJudolTest.export();
          console.log('\n💡 TIP: Paste to Excel, then type: antiJudolTest.next()');
        }, 2000);

      }, 3000);
    });
  }

})();
