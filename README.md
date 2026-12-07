# Incident Alerter

Incident Alerter is a Manifest V3 Chrome extension that checks selected security feeds and shows desktop notifications for new items. It checks about every five minutes and also supports manual scans.

## Features

- Monitors CISA's Known Exploited Vulnerabilities data, DEV.to security articles, and The Hacker News RSS feed.
- Opens an in-popup settings view to enable or disable sources and set comma-separated keyword filters.
- Shows recent alerts in the popup and lets you clear the alert history.
- Resets extension settings and history from the settings view.
- Stores source choices, keywords, and alert history locally in Chrome.

## Test in Chrome

1. Run `package-extension.bat` or use the repository folder directly.
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select the `incident-alerter` folder (or the repository root).
4. Open the extension popup and choose **Check now** to run a scan.
5. Choose the settings button in the popup to open the source and keyword filters; select **Close** to return to alerts.

## Create a ZIP package

On Windows, run `package-extension.bat`. It creates:

- `incident-alerter/` — files for loading the extension unpacked in Chrome.
- `incident-alerter.zip` — a Chrome Web Store upload package, with `manifest.json` at the ZIP root.

Upload the ZIP through the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole). Do not use Chrome's **Pack extension** button for a Web Store submission.

For each extension update, increase the `version` in `manifest.json`, then run the packaging script again.

## Permissions

- `alarms` schedules periodic feed checks.
- `notifications` displays desktop alerts.
- `storage` saves settings and alert history locally.
- Host access is limited to the CISA, DEV.to, and FeedBurner feed domains used by the extension.

## Privacy policy

See [privacy-policy.html](privacy-policy.html). To use it in the Web Store, publish it at a publicly accessible URL, such as with GitHub Pages, and enter that URL in the Privacy policy field.

## License

This project is licensed under the [MIT License](LICENSE). Copyright (c) 2026 hajricod.
