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
    id: "devto",
    name: "DEV Security News",
    type: "devto-json",
    protocol: "https:",
    host: "dev" + ".to",
    path: "/api/articles?tag=security&per_page=10"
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

const MAX_ITEMS_PER_SOURCE = 10;
let scanQueue = Promise.resolve();

function buildUrl(protocol, host, path) {
  return protocol + "//" + host + path;
}

enqueueScan().catch((err) => console.error("Startup scan failed:", err));

chrome.alarms.create("scanLoop", { periodInMinutes: 5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "scanLoop") {
    enqueueScan().catch((err) => console.error("Scheduled scan failed:", err));
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "SCAN_NOW" || message.type === "RESET_SCAN") {
    enqueueScan({ notifyLatestOnReset: message.type === "RESET_SCAN" })
      .then((result) => sendResponse(result))
      .catch((err) => {
        console.error("Scan failed:", err);
        sendResponse({
          status: "error",
          error: err instanceof Error ? err.message : String(err)
        });
      });
    return true;
  }
});

function enqueueScan(options = {}) {
  const scan = scanQueue.then(() => scanAllSources(options));
  scanQueue = scan.catch(() => {});
  return scan;
}

async function safeFetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const rawText = await res.text();
  if (!rawText.trim()) {
    throw new Error("Empty response");
  }

  try {
    return JSON.parse(rawText);
  } catch (err) {
    throw new Error("Invalid JSON response");
  }
}

function parseRssItems(xmlText) {
  const itemBlocks = Array.from(
    xmlText.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi),
    (match) => match[1]
  ).slice(0, MAX_ITEMS_PER_SOURCE);

  return itemBlocks.map((itemBlock) => {
    const readTag = (tagName) => {
      const match = itemBlock.match(new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i"));
      return match
        ? match[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").trim()
        : "";
    };
    const imageMatch = itemBlock.match(/<(?:enclosure|media:content)\b[^>]*\burl=(["'])(.*?)\1[^>]*>/i);

    return {
      title: readTag("title"),
      link: readTag("link"),
      image: imageMatch ? imageMatch[2].trim() : "",
      publishedDate: readTag("pubDate")
    };
  }).filter((item) => item.link);
}

function matchesKeyword(title, keywordList) {
  return keywordList.length === 0 ||
    keywordList.some((keyword) => title.toLowerCase().includes(keyword));
}

function createAlertHistoryItem(source, item) {
  const publishedDate = item.publishedDate || item.pubDate || item.published_at || item.dateAdded || "";
  return {
    source: source.name,
    title: item.title,
    link: item.link,
    image: item.image,
    publishedDate,
    time: publishedDate
      ? publishedDate
      : new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  };
}

async function scanAllSources({ notifyLatestOnReset = false } = {}) {
  const storage = await chrome.storage.local.get([
    "seenLinks",
    "alertHistory",
    "settings",
    "backfilledSources",
    "sourceStatuses"
  ]);
  const seenLinks = storage.seenLinks || {};
  const alertHistory = storage.alertHistory || [];
  const backfilledSources = storage.backfilledSources || {};
  const sourceStatuses = storage.sourceStatuses || {};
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
      let items = [];

      if (source.type === "cisa-json") {
        const data = await safeFetchJson(endpoint);
        if (!data || !Array.isArray(data.vulnerabilities)) {
          throw new Error("Invalid CISA feed format");
        }
        items = data.vulnerabilities
          .slice()
          .sort((a, b) => {
            const aDate = Date.parse(a.dateAdded || "");
            const bDate = Date.parse(b.dateAdded || "");
            return (Number.isNaN(bDate) ? 0 : bDate) - (Number.isNaN(aDate) ? 0 : aDate);
          })
          .slice(0, MAX_ITEMS_PER_SOURCE).map((vuln) => ({
            title: `${vuln.cveID}: ${vuln.vulnerabilityName} (${vuln.vendorProject})`,
            link: buildUrl("https:", "nvd" + ".nist.gov", "/vuln/detail/" + vuln.cveID),
            image: "",
            publishedDate: vuln.dateAdded || ""
          }));
      } else if (source.type === "hn-json") {
        const ids = await safeFetchJson(endpoint);
        if (!Array.isArray(ids)) {
          throw new Error("Invalid Hacker News feed format");
        }
        const latestId = Array.isArray(ids) ? ids.at(0) : null;
        if (latestId) {
          const itemUrl = buildUrl("https:", "hacker-news" + ".firebaseio.com", "/v0/item/" + latestId + ".json");
          const item = await safeFetchJson(itemUrl);
          if (item) {
            items = [{
              title: item.title,
              link: item.url || buildUrl("https:", "news" + ".ycombinator.com", "/item?id=" + latestId),
              image: "",
              publishedDate: item.time ? new Date(item.time * 1000).toISOString() : ""
            }];
          }
        }
      } else if (source.type === "devto-json") {
        const articles = await safeFetchJson(endpoint);
        if (!Array.isArray(articles)) {
          throw new Error("Invalid DEV.to feed format");
        }
        items = articles
          .slice(0, MAX_ITEMS_PER_SOURCE).map((article) => ({
            title: article.title,
            link: article.url,
          image: article.cover_image || "",
          publishedDate: article.published_at || article.published_timestamp || article.created_at || ""
          }));
      } else if (source.type === "rss-xml") {
        const res = await fetch(endpoint, {
          headers: { "Accept": "application/rss+xml, application/xml, text/xml" }
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const xmlText = await res.text();
        items = parseRssItems(xmlText);
        if (items.length === 0) {
          throw new Error("No RSS items found");
        }
      }

      const uniqueItems = items.filter((item, index) =>
        typeof item.title === "string" &&
        item.title.trim() &&
        typeof item.link === "string" &&
        item.link.trim() &&
        items.findIndex((candidate) => candidate.link === item.link) === index
      );
      if (uniqueItems.length === 0) {
        markSourceChecked(sourceStatuses, source);
        continue;
      }

      if (backfilledSources[source.id] !== true) {
        const existingEntries = new Set(
          alertHistory.map((entry) => `${entry.source}\n${entry.link}`)
        );

        for (const item of uniqueItems.slice().reverse()) {
          const entryKey = `${source.name}\n${item.link}`;
          if (matchesKeyword(item.title, keywordList) && !existingEntries.has(entryKey)) {
            alertHistory.unshift(createAlertHistoryItem(source, item));
            existingEntries.add(entryKey);
            if (alertHistory.length > 30) alertHistory.pop();
          }
        }

        seenLinks[source.name] = uniqueItems[0].link;
        backfilledSources[source.id] = true;
        markSourceChecked(sourceStatuses, source);
        if (notifyLatestOnReset && matchesKeyword(uniqueItems[0].title, keywordList)) {
          await showAlertNotification(
            source.name,
            uniqueItems[0].title,
            uniqueItems[0].link,
            uniqueItems[0].image
          );
        }
        continue;
      }

      const previousLink = seenLinks[source.name];
      const previousIndex = uniqueItems.findIndex((item) => item.link === previousLink);
      const newItems = previousLink && previousIndex !== -1
        ? uniqueItems.slice(0, previousIndex)
        : previousLink
          ? uniqueItems
          : uniqueItems.slice(0, 1);
      seenLinks[source.name] = uniqueItems[0].link;

      const notifiedLinks = new Set();
      for (const item of newItems.reverse()) {
        if (matchesKeyword(item.title, keywordList)) {
          alertHistory.unshift(createAlertHistoryItem(source, item));
          if (alertHistory.length > 30) alertHistory.pop();

          await showAlertNotification(source.name, item.title, item.link, item.image);
          notifiedLinks.add(item.link);
        }
      }
      if (
        notifyLatestOnReset &&
        !notifiedLinks.has(uniqueItems[0].link) &&
        matchesKeyword(uniqueItems[0].title, keywordList)
      ) {
        await showAlertNotification(
          source.name,
          uniqueItems[0].title,
          uniqueItems[0].link,
          uniqueItems[0].image
        );
      }
      markSourceChecked(sourceStatuses, source);
    } catch (err) {
      console.error(`[${source.name}] Error:`, err);
      const previousStatus = sourceStatuses[source.id];
      sourceStatuses[source.id] = {
        status: "error",
        checkedAt: new Date().toISOString(),
        lastSuccessAt: previousStatus && previousStatus.lastSuccessAt || null,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }

  await chrome.storage.local.set({
    seenLinks,
    alertHistory,
    backfilledSources,
    sourceStatuses,
    lastChecked: new Date().toLocaleTimeString()
  });

  const failedSources = SOURCES
    .filter((source) =>
      !(settings.enabledSources && settings.enabledSources[source.id] === false) &&
      sourceStatuses[source.id] && sourceStatuses[source.id].status === "error"
    )
    .map((source) => source.id);

  return {
    status: failedSources.length > 0 ? "partial" : "done",
    failedSources
  };
}

function markSourceChecked(sourceStatuses, source) {
  const checkedAt = new Date().toISOString();
  sourceStatuses[source.id] = {
    status: "success",
    checkedAt,
    lastSuccessAt: checkedAt,
    error: ""
  };
}

async function showAlertNotification(sourceName, title, link, imageUrl) {
  const iconPath = chrome.runtime.getURL("icon48.png");
  const sourceFallbackImages = {
    "CISA Exploited Vulnerabilities": "notification-cisa.png",
    "DEV Security News": "notification-dev.png",
    "The Hacker News": "notification-thn.png"
  };
  const fallbackImageUrl = chrome.runtime.getURL(
    sourceFallbackImages[sourceName] || "icon48.png"
  );

  const baseOptions = {
    type: "basic",
    iconUrl: iconPath,
    title: `Alert: ${sourceName}`,
    message: title,
    priority: 2
  };
  const notificationId = `${Date.now()}_${link}`;
  const bannerImageUrl = imageUrl || fallbackImageUrl;

  if (bannerImageUrl) {
    try {
      await chrome.notifications.create(notificationId, {
        ...baseOptions,
        type: "image",
        imageUrl: bannerImageUrl
      });
      return;
    } catch (err) {
      if (bannerImageUrl !== fallbackImageUrl) {
        try {
          await chrome.notifications.create(notificationId, {
            ...baseOptions,
            type: "image",
            imageUrl: fallbackImageUrl
          });
          return;
        } catch (fallbackErr) {
          console.warn(`[${sourceName}] Fallback banner image skipped, using basic notification.`, fallbackErr);
        }
      } else {
        console.warn(`[${sourceName}] Fallback banner image skipped, using basic notification.`, err);
      }
    }
  }

  try {
    await chrome.notifications.create(notificationId, baseOptions);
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
