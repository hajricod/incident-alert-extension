const SOURCES = [
  {
    name: "CISA Exploited Vulnerabilities",
    type: "cisa-json",
    protocol: "https:",
    host: "www.cisa.gov",
    path: "/sites/default/files/feeds/known_exploited_vulnerabilities.json"
  },
  {
    name: "Hacker News Latest",
    type: "hn-json",
    protocol: "https:",
    host: "hacker-news" + ".firebaseio.com",
    path: "/v0/newstories.json"
  },
  {
    name: "DEV Security News",
    type: "devto-json",
    protocol: "https:",
    host: "dev.to",
    path: "/api/articles?tag=security&per_page=1"
  }
];

function buildUrl(protocol, host, path) {
  return protocol + "//" + host + path;
}

console.log("=== Service Worker Started ===");
scanAllSources();

chrome.alarms.create("scanLoop", { periodInMinutes: 5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "scanLoop") {
    scanAllSources();
  }
});

async function safeFetchJson(url, sourceName) {
  console.log(`[${sourceName}] Fetching: ${url}`);
  const res = await fetch(url);
  const rawText = await res.text();
  if (!res.ok || !rawText.trim()) {
    console.warn(`[${sourceName}] HTTP ${res.status} - empty or blocked response.`);
    return null;
  }
  try {
    return JSON.parse(rawText);
  } catch (e) {
    console.warn(`[${sourceName}] Non-JSON response (first 100 chars):`, rawText.slice(0, 100));
    return null;
  }
}

async function scanAllSources() {
  console.log("--- Starting scanAllSources() ---");
  const storage = await chrome.storage.local.get(["seenLinks"]);
  const seenLinks = storage.seenLinks || {};

  for (const source of SOURCES) {
    try {
      const endpoint = buildUrl(source.protocol, source.host, source.path);
      let title = "";
      let link = "";

      if (source.type === "cisa-json") {
        const data = await safeFetchJson(endpoint, source.name);
        const vuln = data && Array.isArray(data.vulnerabilities) ? data.vulnerabilities.at(-1) : null;
        if (vuln) {
          title = `${vuln.cveID}: ${vuln.vulnerabilityName} (${vuln.vendorProject})`;
          link = buildUrl("https:", "nvd.nist.gov", "/vuln/detail/" + vuln.cveID);
        }
      } else if (source.type === "hn-json") {
        const ids = await safeFetchJson(endpoint, source.name);
        const latestId = Array.isArray(ids) ? ids.at(0) : null;
        if (latestId) {
          const itemUrl = buildUrl("https:", "hacker-news" + ".firebaseio.com", "/v0/item/" + latestId + ".json");
          const item = await safeFetchJson(itemUrl, source.name);
          if (item) {
            title = item.title;
            link = item.url || buildUrl("https:", "://ycombinator.com", "/item?id=" + latestId);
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
        console.log(`[${source.name}] NEW ITEM ->`, title);

        chrome.notifications.create(`${Date.now()}_${link}`, {
          type: "basic",
          iconUrl: chrome.runtime.getURL("icon.png"),
          title: `Alert: ${source.name}`,
          message: title,
          priority: 2
        }, (id) => {
          if (chrome.runtime.lastError) {
            console.error(`[${source.name}] Notification Error:`, chrome.runtime.lastError.message);
          } else {
            console.log(`[${source.name}] Notification Sent:`, id);
          }
        });
      } else {
        console.log(`[${source.name}] No new link (link=${link})`);
      }
    } catch (err) {
      console.error(`[${source.name}] Unexpected error:`, err);
    }
  }

  await chrome.storage.local.set({ seenLinks });
  console.log("--- Scan Complete. Saved seenLinks:", seenLinks);
}

chrome.notifications.onClicked.addListener((id) => {
  const idx = id.indexOf("http");
  if (idx !== -1) {
    chrome.tabs.create({ url: id.slice(idx) });
  }
});
