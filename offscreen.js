chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "PARSE_XML") {
    const parser = new DOMParser();
    const doc = parser.parseFromString(message.xml, "text/xml");
    const item = doc.querySelector("item, entry");
    if (!item) {
      sendResponse({ error: "No item found" });
      return;
    }
    const title = item.querySelector("title")?.textContent?.trim() || "New Alert";
    const linkEl = item.querySelector("link");
    const link = linkEl?.getAttribute("href") || linkEl?.textContent?.trim() || "";
    sendResponse({ title, link });
  }
  return true;
});
