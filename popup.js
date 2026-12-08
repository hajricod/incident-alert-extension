document.addEventListener("DOMContentLoaded", () => {
  loadDashboard();

  document.getElementById("scanBtn").addEventListener("click", triggerManualScan);
  document.getElementById("clearBtn").addEventListener("click", clearHistory);
  document.getElementById("settingsBtn").addEventListener("click", showSettings);
  document.getElementById("settingsCloseBtn").addEventListener("click", showDashboard);
  document.getElementById("saveBtn").addEventListener("click", saveSettings);
  document.getElementById("resetBtn").addEventListener("click", resetExtension);
});

const SOURCE_FALLBACK_IMAGES = {
  "CISA Exploited Vulnerabilities": {
    src: "cisa-logo.png",
    alt: "Cybersecurity and Infrastructure Security Agency"
  }
};

async function showSettings() {
  document.getElementById("dashboardView").hidden = true;
  document.getElementById("dashboardActions").hidden = true;
  document.getElementById("settingsView").hidden = false;
  document.getElementById("settingsMessage").textContent = "";

  try {
    await loadSettings();
    document.getElementById("settingsCloseBtn").focus();
  } catch (err) {
    showSettingsMessage(`Unable to load settings: ${err.message}`, true);
  }
}

function showDashboard() {
  document.getElementById("settingsView").hidden = true;
  document.getElementById("dashboardView").hidden = false;
  document.getElementById("dashboardActions").hidden = false;
  document.getElementById("settingsBtn").focus();
  loadDashboard();
}

async function loadDashboard() {
  const data = await chrome.storage.local.get(["alertHistory", "lastChecked"]);
  document.getElementById("lastChecked").textContent = `Last checked: ${data.lastChecked || "Just now"}`;

  renderFeed(data.alertHistory || []);
}

async function loadSettings() {
  const data = await chrome.storage.local.get("settings");
  const settings = data.settings || {};
  const enabledSources = settings.enabledSources || {};

  document.getElementById("srcCisa").checked = enabledSources.cisa !== false;
  document.getElementById("srcThn").checked = enabledSources.thn !== false;
  document.getElementById("srcDevto").checked = enabledSources.devto !== false;
  document.getElementById("keywordsInput").value = settings.keywords || "";
}

function formatPublishedDate(item) {
  const publishedDate = item.publishedDate || item.pubDate || item.published_at || item.dateAdded;
  if (!publishedDate) {
    return item.time || "";
  }

  const date = new Date(publishedDate);
  if (Number.isNaN(date.getTime())) {
    return publishedDate;
  }

  const now = new Date();
  const isToday = date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isToday) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(publishedDate)) {
    return date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  }

  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function showSettingsMessage(text, isError) {
  const message = document.getElementById("settingsMessage");
  message.style.color = isError ? "#fca5a5" : "#4ade80";
  message.textContent = text;
}

function renderFeed(items) {
  const feedList = document.getElementById("feedList");
  feedList.innerHTML = "";

  if (items.length === 0) {
    feedList.innerHTML = `<div class="empty">No alerts recorded yet. Click "Check Now" to scan.</div>`;
    return;
  }

  for (const item of items) {
    const card = document.createElement("div");
    card.className = "item";

    const hasFeedImage = item.image && item.image.startsWith("http");
    const fallbackImage = SOURCE_FALLBACK_IMAGES[item.source];
    if (hasFeedImage || fallbackImage) {
      const img = document.createElement("img");
      img.className = "item-thumb";
      img.src = hasFeedImage ? item.image : fallbackImage.src;
      img.alt = hasFeedImage ? item.source : fallbackImage.alt;
      img.loading = "lazy";
      if (!hasFeedImage) {
        img.classList.add("item-thumb-fallback");
      }
      img.addEventListener("error", () => {
        img.remove();
      });
      card.appendChild(img);
    }

    const body = document.createElement("div");
    body.className = "item-body";

    const meta = document.createElement("div");
    meta.className = "item-meta";
    meta.textContent = `${item.source} • ${formatPublishedDate(item)}`;

    const link = document.createElement("a");
    link.href = item.link;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = item.title;

    body.appendChild(meta);
    body.appendChild(link);
    card.appendChild(body);
    feedList.appendChild(card);
  }
}

function triggerManualScan() {
  const btn = document.getElementById("scanBtn");
  btn.textContent = "Scanning...";
  btn.disabled = true;

  chrome.runtime.sendMessage({ type: "SCAN_NOW" }, () => {
    btn.textContent = "Check Now";
    btn.disabled = false;
    loadDashboard();
  });
}

async function clearHistory() {
  await chrome.storage.local.set({ alertHistory: [] });
  renderFeed([]);
}

async function saveSettings() {
  const saveBtn = document.getElementById("saveBtn");
  saveBtn.disabled = true;
  showSettingsMessage("Saving settings...", false);

  try {
    await chrome.storage.local.set({
      settings: {
        enabledSources: {
          cisa: document.getElementById("srcCisa").checked,
          thn: document.getElementById("srcThn").checked,
          devto: document.getElementById("srcDevto").checked
        },
        keywords: document.getElementById("keywordsInput").value
      }
    });
    showSettingsMessage("Settings saved.", false);
  } catch (err) {
    showSettingsMessage(`Unable to save settings: ${err.message}`, true);
  } finally {
    saveBtn.disabled = false;
  }
}

async function resetExtension() {
  if (!window.confirm("Reset Incident Alerter to fresh-install defaults? This clears all saved extension data and refreshes the feeds.")) {
    return;
  }

  const saveBtn = document.getElementById("saveBtn");
  const resetBtn = document.getElementById("resetBtn");
  let storageCleared = false;
  saveBtn.disabled = true;
  resetBtn.disabled = true;
  showSettingsMessage("Resetting and checking feeds...", false);

  try {
    await chrome.storage.local.clear();
    storageCleared = true;

    const response = await new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: "RESET_SCAN" }, (result) => {
        const runtimeError = chrome.runtime.lastError;
        if (runtimeError) {
          reject(new Error(runtimeError.message));
        } else if (result && result.status === "error") {
          reject(new Error(result.error));
        } else {
          resolve(result);
        }
      });
    });

    await loadSettings();
    await loadDashboard();
    if (response && response.status === "partial") {
      showSettingsMessage("Some feeds were unavailable.", true);
    } else {
      showSettingsMessage("", false);
    }
  } catch (err) {
    if (storageCleared) {
      await loadSettings();
      await loadDashboard();
    }
    showSettingsMessage(
      storageCleared ? `Reset, but the scan failed: ${err.message}` : `Reset failed: ${err.message}`,
      true
    );
  } finally {
    saveBtn.disabled = false;
    resetBtn.disabled = false;
  }
}
