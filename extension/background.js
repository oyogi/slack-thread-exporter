/* Firefox event page. Message bodies never leave this browser. */
"use strict";

const pendingDownloads = new Map();
const slackChannelURL = /^https:\/\/app\.slack\.com\/client\/[A-Z0-9]+\/[A-Z0-9]+(?:[/?#]|$)/i;

browser.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  try {
    if (!slackChannelURL.test(tab.url || "")) {
      await browser.action.setBadgeText({ tabId: tab.id, text: "!" });
      await browser.action.setTitle({ tabId: tab.id, title: "Open a Slack channel at app.slack.com, then click again." });
      return;
    }
    await browser.action.setBadgeText({ tabId: tab.id, text: "" });
    await browser.action.setTitle({ tabId: tab.id, title: "Export Slack threads" });
    try {
      const answer = await browser.tabs.sendMessage(tab.id, { type: "SE_SHOW" });
      if (answer && answer.ok) return;
    } catch (_) {
      // This tab has not had the extension injected yet.
    }
    const results = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["dom.js", "export.js", "collector.js", "panel.js"]
    });
    const failure = results.find((entry) => entry.error);
    if (failure) throw new Error(String(failure.error));
  } catch (error) {
    console.error("Slack Thread Exporter could not open:", error);
    await browser.action.setBadgeText({ tabId: tab.id, text: "!" });
    await browser.action.setTitle({ tabId: tab.id, title: "Could not open exporter. Reload Slack and click the extension again." });
  }
});

function cleanupDownload(id) {
  const url = pendingDownloads.get(id);
  if (url) URL.revokeObjectURL(url);
  pendingDownloads.delete(id);
}

browser.downloads.onChanged.addListener((delta) => {
  if (delta.state && ["complete", "interrupted"].includes(delta.state.current)) cleanupDownload(delta.id);
});

browser.runtime.onMessage.addListener((message, sender) => {
  if (!message || message.type !== "SE_DOWNLOAD") return undefined;
  return (async () => {
    if (sender.id !== browser.runtime.id || !sender.tab || !slackChannelURL.test(sender.url || sender.tab.url || "")) {
      return { ok: false, error: "Downloads can only be requested from the exporter in a Slack channel." };
    }
    if (typeof message.text !== "string" || message.text.length > 150000000) {
      return { ok: false, error: "The export is too large. Collect fewer threads per file." };
    }
    const mime = { "application/json": "application/json;charset=utf-8", "text/markdown": "text/markdown;charset=utf-8", "text/plain": "text/plain;charset=utf-8" }[String(message.mime || "").split(";")[0]];
    if (!mime) return { ok: false, error: "Unsupported export format." };
    const filename = String(message.filename || "slack-export.txt").replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 180) || "slack-export.txt";
    const url = URL.createObjectURL(new Blob([message.text], { type: mime }));
    try {
      const id = await browser.downloads.download({ url, filename, saveAs: true, conflictAction: "uniquify" });
      pendingDownloads.set(id, url);
      // A small local download can finish before its ID has been registered above.
      const [item] = await browser.downloads.search({ id });
      if (item && item.state !== "in_progress") cleanupDownload(id);
      return { ok: true, id };
    } catch (error) {
      URL.revokeObjectURL(url);
      return { ok: false, error: String(error.message || error) };
    }
  })();
});
