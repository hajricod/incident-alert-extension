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
  },
  {
    id: "thn",
    name: "The Hacker News",
    type: "rss-xml",
    protocol: "https:",
    host: "feeds" + ".feedburner.com",
    path: "/TheHackersNews"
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

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "SCAN_NOW") {
    scanAllSources().then(() => sendResponse({ status: "done" }));
    return true;
  }
});

async function safeFetchJson(url) {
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
    enabledSources: { cisa: true, hn: true, devto: true, thn: true },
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
      let imageUrl = "";

      if (source.type === "cisa-json") {
        const data = await safeFetchJson(endpoint);
        const vuln = data && Array.isArray(data.vulnerabilities) ? data.vulnerabilities.at(-1) : null;
        if (vuln) {
          title = `${vuln.cveID}: ${vuln.vulnerabilityName} (${vuln.vendorProject})`;
          link = buildUrl("https:", "nvd" + ".nist.gov", "/vuln/detail/" + vuln.cveID);
        }
      } else if (source.type === "hn-json") {
        const ids = await safeFetchJson(endpoint);
        const latestId = Array.isArray(ids) ? ids.at(0) : null;
        if (latestId) {
          const itemUrl = buildUrl("https:", "hacker-news" + ".firebaseio.com", "/v0/item/" + latestId + ".json");
          const item = await safeFetchJson(itemUrl);
          if (item) {
            title = item.title;
            link = item.url || buildUrl("https:", "news" + ".ycombinator.com", "/item?id=" + latestId);
          }
        }
      } else if (source.type === "devto-json") {
        const articles = await safeFetchJson(endpoint);
        const latest = Array.isArray(articles) ? articles.at(0) : null;
        if (latest) {
          title = latest.title;
          link = latest.url;
          imageUrl = latest.cover_image || "";
        }
      } else if (source.type === "rss-xml") {
        const res = await fetch(endpoint, {
          headers: { "Accept": "application/rss+xml, application/xml, text/xml" }
        });
        const xmlText = await res.text();
        const itemStart = xmlText.indexOf("<item>");
        const itemEnd = xmlText.indexOf("</item>", itemStart);
        if (itemStart !== -1 && itemEnd !== -1) {
          const itemBlock = xmlText.slice(itemStart, itemEnd);

          const tStart = itemBlock.indexOf("<title>") + 7;
          const tEnd = itemBlock.indexOf("</title>", tStart);
          title = itemBlock.slice(tStart, tEnd).replace("<![CDATA[", "").replace("]]>", "").trim();

          const lStart = itemBlock.indexOf("<link>") + 6;
          const lEnd = itemBlock.indexOf("</link>", lStart);
          link = itemBlock.slice(lStart, lEnd).trim();

          const encIdx = itemBlock.indexOf("<enclosure");
          const mediaIdx = itemBlock.indexOf("<media:content");
          const imgTagIdx = encIdx !== -1 ? encIdx : mediaIdx;

          if (imgTagIdx !== -1) {
            const tagEnd = itemBlock.indexOf(">", imgTagIdx);
            const imgTag = itemBlock.slice(imgTagIdx, tagEnd + 1);
            const urlAttrIdx = imgTag.indexOf('url="');
            if (urlAttrIdx !== -1) {
              const urlStart = urlAttrIdx + 5;
              const urlEnd = imgTag.indexOf('"', urlStart);
              imageUrl = imgTag.slice(urlStart, urlEnd).trim();
            }
          }
        }
      }

      if (link && seenLinks[source.name] !== link) {
        seenLinks[source.name] = link;

        const matchesKeyword =
          keywordList.length === 0 ||
          keywordList.some((kw) => title.toLowerCase().includes(kw));

        if (matchesKeyword) {
          alertHistory.unshift({
            source: source.name,
            title: title,
            link: link,
            image: imageUrl,
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          });
          if (alertHistory.length > 30) alertHistory.pop();

          await showAlertNotification(source.name, title, link, imageUrl);
        }
      }
    } catch (err) {
      console.error(`[${source.name}] Error:`, err);
    }
  }

  await chrome.storage.local.set({ seenLinks, alertHistory, lastChecked: new Date().toLocaleTimeString() });
}

async function showAlertNotification(sourceName, title, link, imageUrl) {
  // Make sure this filename matches the actual PNG file in your folder ("icon48.png" or "icon.png")
  const iconPath = chrome.runtime.getURL("icon48.png");

  const baseOptions = {
    type: "basic",
    iconUrl: iconPath,
    title: `Alert: ${sourceName}`,
    message: title,
    priority: 2
  };

  if (imageUrl) {
    try {
      await chrome.notifications.create(`${Date.now()}_${link}`, {
        ...baseOptions,
        type: "image",
        imageUrl: imageUrl
      });
      return;
    } catch (err) {
      console.warn(`[${sourceName}] Banner image skipped, falling back to basic.`);
    }
  }

  try {
    await chrome.notifications.create(`${Date.now()}_${link}`, baseOptions);
  } catch (err) {
    console.error(`[${sourceName}] Notification failed:`, err);
  }
}

chrome.notifications.onClicked.addListener((id) => {
  const idx = id.indexOf("http");
  if (idx !== -1) {
    chrome.tabs.create({ url: id.slice(idx) });
  }
});
