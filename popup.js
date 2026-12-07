document.addEventListener("DOMContentLoaded", () => {
  loadDashboard();

  document.getElementById("saveBtn").addEventListener("click", saveSettings);
  document.getElementById("scanBtn").addEventListener("click", triggerManualScan);
  document.getElementById("clearBtn").addEventListener("click", clearHistory);
  document.getElementById("resetBtn").addEventListener("click", resetExtension);
});

async function loadDashboard() {
  const data = await chrome.storage.local.get(["alertHistory", "settings", "lastChecked"]);

  const settings = data.settings || {
    enabledSources: { cisa: true, thn: true, devto: true },
    keywords: ""
  };

  document.getElementById("srcCisa").checked = settings.enabledSources.cisa !== false;
  document.getElementById("srcThn").checked = settings.enabledSources.thn !== false;

  document.getElementById("srcDevto").checked = settings.enabledSources.devto !== false;
  document.getElementById("keywordsInput").value = settings.keywords || "";
  document.getElementById("lastChecked").textContent = `Last checked: ${data.lastChecked || "Just now"}`;

  renderFeed(data.alertHistory || []);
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

    // Render cover image if present and valid HTTP(S) URL
    if (item.image && item.image.startsWith("http")) {
      const img = document.createElement("img");
      img.className = "item-thumb";
      img.src = item.image;
      img.alt = item.source;
      img.loading = "lazy";
      // Hide image element cleanly if remote server blocks hotlinking
      img.addEventListener("error", () => {
        img.remove();
      });
      card.appendChild(img);
    }

    const body = document.createElement("div");
    body.className = "item-body";

    const meta = document.createElement("div");
    meta.className = "item-meta";
    meta.textContent = `${item.source} • ${item.time}`;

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

async function saveSettings() {
  const settings = {
    enabledSources: {
      cisa: document.getElementById("srcCisa").checked,
      thn: document.getElementById("srcThn").checked,
      devto: document.getElementById("srcDevto").checked
    },
    keywords: document.getElementById("keywordsInput").value
  };

  await chrome.storage.local.set({ settings });
  const msg = document.getElementById("saveMsg");
  msg.textContent = "Saved!";
  setTimeout(() => (msg.textContent = ""), 2000);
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

async function resetExtension() {
  if (!window.confirm("Reset Incident Alerter to fresh-install defaults? This clears all saved extension data and refreshes the feeds.")) {
    return;
  }

  const resetBtn = document.getElementById("resetBtn");
  const scanBtn = document.getElementById("scanBtn");
  const message = document.getElementById("saveMsg");
  let storageCleared = false;

  resetBtn.disabled = true;
  scanBtn.disabled = true;
  resetBtn.textContent = "Resetting...";
  message.textContent = "Resetting and checking feeds...";
  message.style.color = "#94a3b8";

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

    await loadDashboard();
    if (response && response.status === "partial") {
      message.style.color = "#fbbf24";
      message.textContent = "Some feeds were unavailable.";
    } else {
      message.textContent = "";
    }
  } catch (err) {
    if (storageCleared) {
      await loadDashboard();
    }
    message.style.color = "#fca5a5";
    message.textContent = storageCleared
      ? `Reset, but the scan failed: ${err.message}`
      : `Reset failed: ${err.message}`;
  } finally {
    resetBtn.disabled = false;
    scanBtn.disabled = false;
    resetBtn.textContent = "Reset Extension";
  }
}
