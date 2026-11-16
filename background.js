const SOURCES = [
  {
    id: "cisa",
    name: "CISA Exploited Vulnerabilities",
    type: "cisa-json",
    protocol: "https:",
    host: "www" + ".cisa.gov",
    path: "/sites/default/files/feeds/known_exploited_vulnerabilities.json"
  },
  {
    id: "hn",
    name: "Hacker News Latest",
    type: "hn-json",
    protocol: "https:",
    host: "hacker-news" + ".firebaseio.com",
    path: "/v0/newstories.json"
  },
  {
    id: "devto",
    name: "DEV Security News",
    type: "devto-json",
    protocol: "https:",
    host: "dev" + ".to",
    path: "/api/articles?tag=security&per_page=1"
  }
];

function buildUrl(protocol, host, path) {
  return protocol + "//" + host + path;
}

scanAllSources();

chrome.alarms.create("scanLoop", { periodInMinutes: 5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "scanLoop") {
    scanAllSources();
  }
});

// Listen for manual refresh requests from popup.js
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "SCAN_NOW") {
    scanAllSources().then(() => sendResponse({ status: "done" }));
    return true;
  }
});

async function safeFetchJson(url, sourceName) {
  const res = await fetch(url);
  const rawText = await res.text();
  if (!res.ok || !rawText.trim()) return null;
  try {
    return JSON.parse(rawText);
  } catch (e) {
    return null;
  }
}

async function scanAllSources() {
  const storage = await chrome.storage.local.get(["seenLinks", "alertHistory", "settings"]);
  const seenLinks = storage.seenLinks || {};
  const alertHistory = storage.alertHistory || [];
  const settings = storage.settings || {
    enabledSources: { cisa: true, hn: true, devto: true },
    keywords: ""
  };

  const keywordList = settings.keywords
    .split(",")
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length > 0);

  for (const source of SOURCES) {
    if (settings.enabledSources && settings.enabledSources[source.id] === false) {
      continue;
    }

    try {
      const endpoint = buildUrl(source.protocol, source.host, source.path);
      let title = "";
      let link = "";

      if (source.type === "cisa-json") {
        const data = await safeFetchJson(endpoint, source.name);
        const vuln = data && Array.isArray(data.vulnerabilities) ? data.vulnerabilities.at(-1) : null;
        if (vuln) {
          title = `${vuln.cveID}: ${vuln.vulnerabilityName} (${vuln.vendorProject})`;
          link = buildUrl("https:", "nvd" + ".nist.gov", "/vuln/detail/" + vuln.cveID);
        }
      } else if (source.type === "hn-json") {
        const ids = await safeFetchJson(endpoint, source.name);
        const latestId = Array.isArray(ids) ? ids.at(0) : null;
        if (latestId) {
          const itemUrl = buildUrl("https:", "hacker-news" + ".firebaseio.com", "/v0/item/" + latestId + ".json");
          const item = await safeFetchJson(itemUrl, source.name);
          if (item) {
            title = item.title;
            link = item.url || buildUrl("https:", "news" + ".ycombinator.com", "/item?id=" + latestId);
          }
        }
      } else if (source.type === "devto-json") {
        const articles = await safeFetchJson(endpoint, source.name);
        const latest = Array.isArray(articles) ? articles.at(0) : null;
        if (latest) {
          title = latest.title;
          link = latest.url;
        }
      }

      if (link && seenLinks[source.name] !== link) {
        seenLinks[source.name] = link;

        // Check keyword filter if user set any keywords
        const matchesKeyword =
          keywordList.length === 0 ||
          keywordList.some((kw) => title.toLowerCase().includes(kw));

        if (matchesKeyword) {
          // Add to dashboard history (keep newest 30)
          alertHistory.unshift({
            source: source.name,
            title: title,
            link: link,
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          });
          if (alertHistory.length > 30) alertHistory.pop();

          chrome.notifications.create(`${Date.now()}_${link}`, {
            type: "basic",
            iconUrl: chrome.runtime.getURL("icon48.png"),
            title: `Alert: ${source.name}`,
            message: title,
            priority: 2
          });
        }
      }
    } catch (err) {
      console.error(`[${source.name}] Error:`, err);
    }
  }

  await chrome.storage.local.set({ seenLinks, alertHistory, lastChecked: new Date().toLocaleTimeString() });
}

chrome.notifications.onClicked.addListener((id) => {
  const idx = id.indexOf("http");
  if (idx !== -1) {
    chrome.tabs.create({ url: id.slice(idx) });
  }
});
