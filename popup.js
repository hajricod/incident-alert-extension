document.addEventListener("DOMContentLoaded", () => {
  loadDashboard();

  document.getElementById("saveBtn").addEventListener("click", saveSettings);
  document.getElementById("scanBtn").addEventListener("click", triggerManualScan);
  document.getElementById("clearBtn").addEventListener("click", clearHistory);
});

async function loadDashboard() {
  const data = await chrome.storage.local.get(["alertHistory", "settings", "lastChecked"]);

  const settings = data.settings || {
    enabledSources: { cisa: true, hn: true, devto: true },
    keywords: ""
  };

  document.getElementById("srcCisa").checked = settings.enabledSources.cisa !== false;
  document.getElementById("srcHn").checked = settings.enabledSources.hn !== false;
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
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `
      <div class="item-meta">${item.source} • ${item.time}</div>
      <a href="${item.link}" target="_blank" rel="noopener noreferrer">${item.title}</a>
    `;
    feedList.appendChild(div);
  }
}

async function saveSettings() {
  const settings = {
    enabledSources: {
      cisa: document.getElementById("srcCisa").checked,
      hn: document.getElementById("srcHn").checked,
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

  // Clear seenLinks so Check Now fetches the latest top items fresh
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
