// popup.js
/**
 * Elemen checkbox untuk persetujuan pengguna.
 * @type {HTMLInputElement}
 */
const consentEl = document.getElementById("consent");
/**
 * Elemen toggle switch untuk mengaktifkan/menonaktifkan pemblokiran.
 * @type {HTMLElement}
 */
const toggleEl = document.getElementById("toggle");
/**
 * Elemen teks status (Aktif/Nonaktif).
 * @type {HTMLElement}
 */
const statusText = document.getElementById("statusText");
/**
 * Elemen indikator titik status (hijau/abu-abu).
 * @type {HTMLElement}
 */
const statusDot = document.getElementById("statusDot");
/**
 * Container kartu kontrol utama.
 * @type {HTMLElement}
 */
const controlCard = document.getElementById("controlCard");

// Load awal
chrome.storage.sync.get(
  { consentGiven: false, blockingEnabled: false },
  ({ consentGiven, blockingEnabled }) => {
    consentEl.checked = consentGiven;
    updateUI(consentGiven, blockingEnabled);
    updateQueueCount();
  }
);

// Consent
/**
 * Event listener untuk perubahan checkbox persetujuan.
 * Menyimpan status ke storage dan memperbarui UI.
 */
consentEl.addEventListener("change", () => {
  const consentGiven = consentEl.checked;
  chrome.storage.sync.set({ consentGiven }, () => {
    if (!consentGiven) {
      chrome.storage.sync.set({ blockingEnabled: false }, () => {
        updateUI(false, false);
        broadcastChange({ consentGiven: false, blockingEnabled: false });
      });
    } else {
      chrome.storage.sync.get({ blockingEnabled: false }, state => {
        updateUI(true, state.blockingEnabled);
        broadcastChange({ consentGiven: true, blockingEnabled: state.blockingEnabled });
      });
    }
  });
});

// Toggle
/**
 * Event listener untuk klik pada toggle switch.
 * Mengubah status pemblokiran jika persetujuan sudah diberikan.
 */
toggleEl.addEventListener("click", () => {
  chrome.storage.sync.get({ consentGiven: false, blockingEnabled: false }, state => {
    if (!state.consentGiven) return;
    const next = !state.blockingEnabled;
    chrome.storage.sync.set({ blockingEnabled: next }, () => {
      updateUI(true, next);
      broadcastChange({ consentGiven: true, blockingEnabled: next });
    });
  });
});

// UI Update
/**
 * Memperbarui tampilan UI popup berdasarkan status persetujuan dan pemblokiran.
 * @param {boolean} consent - Status persetujuan pengguna.
 * @param {boolean} enabled - Status aktif/tidaknya pemblokiran.
 */
function updateUI(consent, enabled) {
  if (!consent) {
    toggleEl.classList.add("disabled");
    toggleEl.classList.remove("on");
    statusText.textContent = "Menunggu izin";
    statusText.classList.remove("active");
    statusDot.classList.remove("active");
    controlCard.classList.remove("active");
  } else {
    toggleEl.classList.remove("disabled");
    if (enabled) {
      toggleEl.classList.add("on");
      statusText.textContent = "Aktif melindungi";
      statusText.classList.add("active");
      statusDot.classList.add("active");
      controlCard.classList.add("active");
    } else {
      toggleEl.classList.remove("on");
      statusText.textContent = "Nonaktif";
      statusText.classList.remove("active");
      statusDot.classList.remove("active");
      controlCard.classList.remove("active");
    }
  }
}

// Broadcast ke content script
/**
 * Mengirimkan pesan perubahan pengaturan ke semua tab aktif dan background script.
 * @param {Object} partial - Objek berisi perubahan pengaturan (misal: { blockingEnabled: true }).
 */
function broadcastChange(partial) {
  chrome.storage.sync.get(
    { consentGiven: false, blockingEnabled: false },
    (s) => {
      chrome.tabs.query({}, tabs => {
        tabs.forEach(tab => {
          if (tab.id) {
            chrome.tabs.sendMessage(tab.id, {
              type: "AJ_SETTINGS_CHANGED",
              consentGiven: s.consentGiven,
              blockingEnabled: s.blockingEnabled,
              ...partial
            }).catch(() => { });
          }
        });
      });

      // Notify background
      chrome.runtime.sendMessage({
        type: "AJ_SETTINGS_CHANGED",
        ...s,
        ...partial
      }).catch(() => { });
    }
  );
}

/**
 * Meminta informasi jumlah antrean laporan dari background script dan menampilkannya.
 */
function updateQueueCount() {
  chrome.runtime.sendMessage({ type: "AJ_GET_QUEUE_INFO" }, (resp) => {
    const el = document.getElementById("queueCount");
    if (el && resp && typeof resp.length === 'number') {
      el.textContent = resp.length;
    }
  });
}
