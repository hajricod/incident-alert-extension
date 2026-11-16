document.addEventListener("DOMContentLoaded", () => {
  loadDashboard();

  document.getElementById("saveBtn").addEventListener("click", saveSettings);
  document.getElementById("scanBtn").addEventListener("click", triggerManualScan);
  document.getElementById("clearBtn").addEventListener("click", clearHistory);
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

  chrome.storage.local.remove("seenLinks", () => {
    chrome.runtime.sendMessage({ type: "SCAN_NOW" }, () => {
      btn.textContent = "Check Now";
      btn.disabled = false;
      loadDashboard();
    });
  });
}

async function clearHistory() {
  await chrome.storage.local.set({ alertHistory: [] });
  renderFeed([]);
}
