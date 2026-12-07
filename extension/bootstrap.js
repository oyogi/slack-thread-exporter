/* Quiet, local entry point. Collection still starts only from the panel. */
(() => {
  "use strict";
  if (globalThis.SlackExportBootstrap) return;
  const api = globalThis.browser || globalThis.chrome;
  const pageId = globalThis.__SlackExportPageId || crypto.randomUUID();
  globalThis.__SlackExportPageId = pageId;
  globalThis.SlackExportBootstrap = true;
  api.runtime.onMessage.addListener((message, sender) => {
    if (message?.type === "SE_PAGE_ID" && sender.id === api.runtime.id) return Promise.resolve({ ok: true, pageId });
    return undefined;
  });
  function ready() {
    // No Slack data is read, and no panel is injected before explicit activation.
    void api.runtime.sendMessage({ type: "SE_PAGE_READY", pageId }).catch(() => {});
  }
  window.addEventListener("pageshow", event => { if (event.persisted) ready(); });
  ready();
})();
