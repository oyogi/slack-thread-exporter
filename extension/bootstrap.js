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
  // Slack is a SPA: channel navigation may use pushState without a reload or
  // popstate event. Monitor only the pathname, not thread_ts query updates.
  // A quiet notification lets the background restore a missing panel while the
  // panel itself refreshes its active channel without a second toolbar click.
  let lastRoute = location.pathname;
  function checkRoute() {
    const route = location.pathname;
    if (route === lastRoute) return;
    lastRoute = route;
    globalThis.SlackExportPanel?.refresh?.();
    void api.runtime.sendMessage({ type: "SE_ROUTE_CHANGED", pageId, route }).catch(() => {});
  }
  setInterval(checkRoute, 500);
  window.addEventListener("popstate", checkRoute);
  window.addEventListener("hashchange", checkRoute);
  function ready() {
    // No Slack data is read, and no panel is injected before explicit activation.
    void api.runtime.sendMessage({ type: "SE_PAGE_READY", pageId }).catch(() => {});
  }
  window.addEventListener("pageshow", event => { if (event.persisted) ready(); });
  ready();
})();
