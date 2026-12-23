/* One local Slack panel for collecting, recovering, and downloading threads. */
(() => {
  "use strict";
  const autoload = globalThis.__SlackExportAutoload === true;
  if (globalThis.SlackExportPanel) { globalThis.SlackExportPanel.show({ focus: !autoload }); return; }
  const api = globalThis.browser || globalThis.chrome;
  const format = globalThis.SlackExportFormat;
  const jobs = globalThis.SlackExportJobs;
  const i18n = globalThis.SlackExportI18n;
  const t = i18n?.t || ((_key, fallback, values = []) => fallback.replace(/\$(\d+)/g, (match, index) => String(values[Number(index) - 1] ?? match)));
  const host = document.createElement("div");
  host.id = "slack-thread-exporter-panel";
  host.setAttribute("data-slack-exporter-root", "");
  const shadow = host.attachShadow({ mode: "closed" });
  shadow.innerHTML = `
    <style>
      :host { all: initial; position: fixed; top: 0; right: 0; z-index: 2147483646; color-scheme: light dark; --surface: #fff; --subtle: #f4f6f6; --text: #202b2b; --muted: #5e6b6b; --border: #d6dfdd; --control-border: #84938f; --hover: #eaf0ee; --accent: #0f766e; --accent-hover: #095f59; --accent-text: #fff; --selected: #e2f2ee; --selected-text: #075f57; --track: #e0e8e5; }
      *, *::before, *::after { box-sizing: border-box; }
      .panel, .reopen { font: 14px/1.45 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: var(--text); }
      .panel { display: flex; flex-direction: column; width: 336px; max-width: 100vw; max-height: 100vh; max-height: 100dvh; overflow: hidden; background: var(--surface); border: 1px solid var(--border); border-radius: 0; }
      header { flex: 0 0 auto; display: flex; align-items: flex-start; gap: 9px; padding: 8px 8px 8px 12px; border-bottom: 1px solid var(--border); }
      .brand-icon { flex: 0 0 22px; width: 22px; height: 22px; margin-top: 2px; }
      .heading { min-width: 0; flex: 1; }
      h1 { margin: 0; font-size: 16px; line-height: 1.4; font-weight: 720; letter-spacing: -.2px; }
      .source, .hint { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
      .source { margin-top: 3px; font-weight: 550; }
      #mode-note { margin: 2px 0 0; }
      main { flex: 1 1 auto; min-height: 0; padding: 12px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
      fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
      .field-label, legend { display: block; margin: 0 0 6px; padding: 0; font-size: 12px; font-weight: 700; }
      .setting { margin-top: 12px; }
      input, button, summary { font: inherit; min-width: 44px; min-height: 44px; }
      input[type="number"] { display: block; width: 100%; min-height: 44px; padding: 8px; border: 1px solid var(--control-border); border-radius: 7px; background: var(--surface); color: var(--text); font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
      .count-controls { display: grid; grid-template-columns: 88px minmax(0, 1fr); align-items: center; gap: 12px; }
      .hint { margin: 5px 0 0; line-height: 1.5; }
      button { padding: 10px 12px; border: 1px solid var(--control-border); border-radius: 7px; background: var(--surface); color: var(--text); font-weight: 650; cursor: pointer; transition: background-color 130ms ease, border-color 130ms ease; }
      button:hover:enabled:not([aria-disabled="true"]), summary:hover { background: var(--hover); }
      button:disabled, button[aria-disabled="true"] { color: var(--muted); cursor: default; }
      button[aria-busy="true"] { cursor: progress; }
      button:focus-visible, input[type="number"]:focus-visible, input[type="range"]:focus-visible, summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
      #minimize { flex: 0 0 44px; width: 44px; height: 44px; padding: 0; margin-top: -5px; border-color: transparent; color: var(--muted); font-size: 23px; font-weight: 400; }
      .primary { border-color: var(--accent); background: var(--accent); color: var(--accent-text); }
      .primary:hover:enabled:not([aria-disabled="true"]) { background: var(--accent-hover); border-color: var(--accent-hover); }
      .primary:disabled { color: var(--muted); background: var(--subtle); border-color: var(--border); }
      .primary[aria-disabled="true"] { color: var(--accent-text); opacity: .8; }
      .segments { --count: 2; --index: 0; position: relative; display: grid; grid-template-columns: repeat(var(--count), minmax(0, 1fr)); padding: 3px; isolation: isolate; border: 1px solid var(--border); border-radius: 8px; background: var(--subtle); }
      .segments::before { content: ""; position: absolute; z-index: -1; top: 3px; bottom: 3px; left: 3px; width: calc((100% - 6px) / var(--count)); border: 1px solid color-mix(in srgb, var(--accent) 24%, transparent); border-radius: 5px; background: var(--selected); transform: translateX(calc(var(--index) * 100%)); transition: transform 180ms cubic-bezier(.2,.7,.2,1); }
      .segment { position: relative; display: flex; align-items: center; justify-content: center; min-height: 44px; margin: 0; padding: 8px 4px; border-radius: 5px; color: var(--muted); font-size: 12px; font-weight: 650; cursor: pointer; text-align: center; }
      .segment input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
      .segment:has(input:checked) { color: var(--selected-text); }
      .segment:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 1px; }
      .segment:has(input:disabled) { cursor: default; opacity: .65; }
      details { margin-top: 9px; }
      summary { display: flex; align-items: center; gap: 7px; padding: 10px 0; color: var(--muted); font-size: 12px; border-radius: 5px; cursor: pointer; list-style: none; }
      summary::-webkit-details-marker { display: none; }
      summary::before { content: "›"; flex: 0 0 10px; font-size: 18px; line-height: 1; transition: transform 150ms ease; }
      details[open] summary::before { transform: rotate(90deg); }
      #delay-value { margin-left: auto; color: var(--text); font-size: 12px; font-variant-numeric: tabular-nums; }
      input[type="range"] { display: block; width: 100%; height: 44px; padding: 0; margin: 0; background: transparent; accent-color: var(--accent); cursor: pointer; }
      input[type="range"]::-moz-range-track { height: 4px; background: var(--track); border-radius: 3px; }
      input[type="range"]::-moz-range-progress { height: 4px; background: var(--accent); border-radius: 3px; }
      input[type="range"]::-moz-range-thumb { width: 18px; height: 18px; border: 2px solid var(--surface); border-radius: 50%; background: var(--accent); }
      .delay-caption { display: flex; justify-content: space-between; color: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums; }
      .actions { display: grid; gap: 8px; margin-top: 8px; }
      .actions button, #json { width: 100%; }
      #statusbox { margin-bottom: 13px; }
      .status { white-space: pre-line; overflow-wrap: anywhere; font-size: 13px; font-weight: 650; }
      .summary { margin: 8px 0 0; color: var(--text); font-size: 17px; font-weight: 600; font-variant-numeric: tabular-nums; }
      progress { display: block; width: 100%; height: 6px; margin: 10px 0 0; border: 0; border-radius: 4px; overflow: hidden; background: var(--track); accent-color: var(--accent); }
      progress::-moz-progress-bar { background: var(--accent); }
      .detail { margin: 8px 0 0; color: var(--muted); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
      .warning { margin-top: 9px; padding-left: 9px; border-left: 2px solid var(--control-border); color: var(--muted); white-space: pre-line; overflow-wrap: anywhere; font-size: 12px; }
      .downloads { display: grid; gap: 4px; margin-top: 9px; }
      .downloads .hint { margin: 0; }
      #form:not([hidden]) { margin-top: 15px; }
      .panel[data-state="idle"] #form, .panel[data-state="empty"] #form { margin-top: 0; }
      #clear { margin-top: 8px; padding-left: 0; padding-right: 0; border-color: transparent; color: var(--muted); font-size: 12px; text-align: left; }
      #clear:hover { color: var(--text); }
      .reopen { padding: 10px 12px; background: var(--surface); border: 1px solid var(--control-border); border-radius: 0; }
      [hidden] { display: none !important; }
      @media (prefers-color-scheme: dark) { :host { --surface: #202828; --subtle: #293333; --text: #edf3f1; --muted: #b2c1bd; --border: #40534e; --control-border: #788e86; --hover: #34433f; --accent: #6ad9bd; --accent-hover: #96e6d2; --accent-text: #123b32; --selected: #23483e; --selected-text: #98ebd5; --track: #3d514b; } }
      @media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; } }
    </style>
    <section class="panel" aria-labelledby="title" data-state="idle">
      <header><img id="brand-icon" class="brand-icon" alt="" hidden><div class="heading"><h1 id="title" data-i18n="appTitle">Slack export</h1><div class="source" id="source"></div><p class="hint" id="mode-note"></p></div><button type="button" id="minimize" aria-label="Minimize Slack export" data-i18n-aria-label="minimizeExport" title="Minimize" data-i18n-title="minimize">−</button></header>
      <main>
        <div id="statusbox" hidden><div id="status" class="status" role="status" aria-live="polite" aria-atomic="true"></div><p id="summary" class="summary" hidden></p><progress id="progress" value="0" max="10" hidden aria-label="Messages collected" data-i18n-aria-label="messagesCollected"></progress><p id="detail" class="detail" hidden></p><p id="export-source" class="hint" hidden></p><div id="warning" class="warning" hidden></div></div>
        <div class="actions" id="run-actions" hidden><button id="stop" class="primary" type="button" data-i18n="stopKeepPartial">Stop &amp; keep partial</button></div>
        <div class="downloads" id="downloads" aria-label="Download export" data-i18n-aria-label="downloadExport" hidden><button type="button" class="primary" id="json" data-i18n="downloadExport">Download export</button></div>
        <form id="form">
          <fieldset id="settings">
            <label id="count-label" class="field-label" for="count" data-i18n="messagesLabel">Messages</label><div class="count-controls"><input id="count" name="count" type="number" inputmode="numeric" min="1" max="1000" step="1" value="10" required><input id="count-range" type="range" min="1" max="1000" step="1" value="10" aria-labelledby="count-label"></div>
            <fieldset id="position" class="setting"><legend data-i18n="startFrom">Start from</legend><div class="segments" id="position-segments"><label class="segment" for="position-latest"><input type="radio" id="position-latest" name="position" value="latest" checked><span data-i18n="positionLatest">Latest</span></label><label class="segment" for="position-current"><input type="radio" id="position-current" name="position" value="current"><span data-i18n="positionCurrent">Current position</span></label></div></fieldset>
            <fieldset id="mode-field" class="setting" hidden><legend data-i18n="structureLabel">Structure</legend><div class="segments" id="mode-segments" style="--count: 3"><label class="segment" for="mode-threads"><input type="radio" id="mode-threads" name="mode" value="threads" checked><span data-i18n="structureThreads">Threads</span></label><label class="segment" for="mode-questions"><input type="radio" id="mode-questions" name="mode" value="questions"><span data-i18n="structureQuestions">Questions</span></label><label class="segment" for="mode-reviews"><input type="radio" id="mode-reviews" name="mode" value="reviews"><span data-i18n="structureReviews">Reviews</span></label></div></fieldset>
            <details id="loading-options"><summary><span data-i18n="loadingDelay">Loading delay</span><span id="delay-value" aria-hidden="true">500 ms</span></summary><input id="delay" aria-label="Wait per step (ms)" data-i18n-aria-label="waitPerStep" type="range" min="300" max="5000" step="100" value="500"><div class="delay-caption" aria-hidden="true"><span>300 ms</span><span>5000 ms</span></div></details>
          </fieldset>
          <div class="actions"><button class="primary" id="start" type="submit" data-i18n="collect">Collect</button></div>
        </form>
        <button id="clear" type="button" data-i18n="clearSavedExport" hidden>Clear saved export</button>
      </main>
    </section>
    <button type="button" id="reopen" class="reopen" data-i18n="appTitle" hidden>Slack export</button>`;
  i18n?.localize(shadow);
  host.lang = i18n?.language || "en";
  const nodes = new Map();
  const $ = selector => { if (!nodes.has(selector)) nodes.set(selector, shadow.querySelector(selector)); return nodes.get(selector); };
  const panel = $(".panel");
  const form = $("#form");
  if (api?.runtime?.getURL) { $("#brand-icon").src = api.runtime.getURL("icons/icon.svg"); $("#brand-icon").hidden = false; }
  let context = null;
  let contextReady = false;
  let detectedMode = "threads";
  let job = null;
  let recovered = false;
  let counts = null;
  let jobFingerprint = null;
  let storageVersion = 0;
  let run = null;
  let ownedRunId = null;
  let collector = null;
  let queue = null;
  let lastProgress = null;
  let saveBlocked = false;
  let remoteStopId = null;
  let downloading = false;
  let clearing = false;
  let actionMessage = "";
  let dataWarning = "";
  let opener = null;
  let lastPanelFocus = null;
  let contextTimer = null;
  let observedRoot = null;
  let preferencesTouched = false;
  let minimizedTouched = false;
  let preferencesTimer = null;
  let preferenceWrites = Promise.resolve();
  let pendingPreferences = {};
  const warnings = new Map();
  const preferenceKey = "slackExportPreferences";

  function text(selector, value) { const node = $(selector); const content = String(value ?? ""); if (node.textContent !== content) node.textContent = content; }
  function warning(key, value) { if (value) warnings.set(key, String(value)); else warnings.delete(key); }
  function running() { return Boolean(run); }
  function active() { return running() || jobs.active(job); }
  function currentView() { return run ? { id: run.id, source: run.source, options: run.options, state: run.stopping ? "stopping" : "running", progress: lastProgress } : job; }
  function radio(name) { return shadow.querySelector(`input[name="${name}"]:checked`)?.value; }
  function selectRadio(name, value) { const node = shadow.querySelector(`input[name="${name}"][value="${value}"]`); if (node) node.checked = true; updateSegments(name); }
  function updateSegments(name) { const inputs = [...shadow.querySelectorAll(`input[name="${name}"]`)]; $(`#${name}-segments`).style.setProperty("--index", Math.max(0, inputs.findIndex(input => input.checked))); }
  function syncCount() {
    const count = Number($("#count").value);
    if (Number.isInteger(count) && count >= 1 && count <= 1000) $("#count-range").value = String(count);
  }
  function updateDelay() { const value = t("delayValue", "$1 ms", [$("#delay").value]); text("#delay-value", value); $("#delay").setAttribute("aria-valuetext", value); }
  function buttonState(selector, busy, label) { $(selector).setAttribute("aria-disabled", String(busy)); $(selector).setAttribute("aria-busy", String(busy)); text(selector, label); }
  function canFocus(node) { return node?.isConnected && !node.disabled && !node.matches?.(":disabled") && !node.closest("[hidden]") && node.getClientRects().length > 0; }
  function revealControl(node) {
    const main = $("main");
    if (!main.contains(node)) return;
    const viewport = main.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    // Keep the focus outline inside the panel without scrolling the Slack pane.
    if (rect.top < viewport.top + 4) main.scrollTop -= viewport.top + 4 - rect.top;
    else if (rect.bottom > viewport.bottom - 4) main.scrollTop += rect.bottom - viewport.bottom + 4;
  }
  function focus(node) {
    if (!canFocus(node)) return;
    node.focus({ preventScroll: true });
    revealControl(node);
  }
  function sameChannel(left, right) { return left?.channel_id && left.channel_id === right?.channel_id && left.workspace_id === right?.workspace_id; }

  function updateJob(next, fromStorage = false) {
    if (!fromStorage || jobs.active(next)) recovered = false;
    else if (next && (!job || job.id !== next.id)) recovered = true;
    job = next;
    const raw = next?.dataset;
    const fingerprint = next?.id && next.updatedAt ? JSON.stringify([next.id, next.updatedAt, next.state, storageVersion, next.error, raw?.status, raw?.stop_reason, raw?.threads?.length, raw?.warnings?.length, next.progress?.collected, next.progress?.replies]) : null;
    if (fingerprint !== null && fingerprint === jobFingerprint) return;
    jobFingerprint = fingerprint;
    counts = null;
    dataWarning = "";
    if (!next || !jobs.active(next)) remoteStopId = null;
    if (next?.dataset) {
      try {
        counts = format.counts(next.dataset);
        const notes = [...(next.dataset.warnings || [])];
        if (!jobs.active(next)) {
          const unverified = counts.partial_threads + counts.unknown_threads;
          if (unverified) notes.unshift(t("unverifiedThreads", "Threads with missing or unverified replies: $1. The export includes details.", [unverified]));
          if (next.dataset.status !== "complete" && next.dataset.status !== "stopped" && next.dataset.stop_reason && !notes.length) notes.push(format.runNote(next.dataset.stop_reason));
        }
        dataWarning = [...new Set(notes.map(String))].join("\n");
        warning("data", "");
      } catch (error) { warning("data", t("snapshotReadFailed", "The saved snapshot could not be read: $1", [error.message])); }
    } else warning("data", "");
  }

  function render() {
    const previousFocus = shadow.activeElement;
    const view = currentView();
    const isActive = active();
    const stopping = Boolean(run?.stopping || (job && remoteStopId === job.id) || view?.state === "stopping");
    const captured = run ? Math.max(0, Number(lastProgress?.collected || 0)) : counts?.captured_threads || 0;
    const replies = run ? Math.max(0, Number(lastProgress?.replies || 0)) : counts?.captured_replies || 0;
    const requested = Number(run?.options.count || counts?.requested_threads || view?.options?.count || view?.progress?.requested || 0);
    const hasData = captured > 0;
    const partial = isActive || job?.state === "interrupted" || job?.dataset?.status !== "complete";
    const known = detectedMode !== "threads";
    panel.dataset.state = isActive ? stopping ? "stopping" : "running" : job ? hasData ? partial ? "partial" : "complete" : "empty" : warnings.size ? "error" : "idle";
    $("#settings").disabled = isActive || clearing;
    $("#form").hidden = isActive;
    $("#start").disabled = !context?.channel_id || !contextReady || clearing;
    $("#mode-field").hidden = known;
    $("#mode-note").hidden = !known;
    text("#mode-note", detectedMode === "questions" ? t("modeQuestions", "Questions + answers") : detectedMode === "reviews" ? t("modeReviews", "Tasks + review feedback") : "");
    text("#source", (contextReady ? context?.channel_name : context?.channel_id) || context?.channel_id || t("openSlackChannel", "Open a Slack channel."));
    text("#start", hasData ? t("collectAgain", "Collect again") : t("collect", "Collect"));
    $("#start").classList.toggle("primary", !hasData);
    $("#run-actions").hidden = !isActive;
    buttonState("#stop", stopping, stopping ? t("stopping", "Stopping…") : t("stopKeepPartial", "Stop & keep partial"));
    $("#downloads").hidden = !hasData;
    $("#json").classList.toggle("primary", !isActive);
    buttonState("#json", downloading, downloading ? t("requestingDownload", "Preparing download…") : partial ? t("downloadPartialExport", "Download partial export") : t("downloadExport", "Download export"));
    $("#clear").hidden = !job || isActive;
    buttonState("#clear", clearing, clearing ? t("clearingSavedExport", "Clearing saved export…") : t("clearSavedExport", "Clear saved export"));
    $("#summary").hidden = !view;
    text("#summary", replies === 1 ? t("threadSummaryOneReply", "$1 / $2 threads · $3 reply", [captured, requested || "?", replies]) : t("threadSummary", "$1 / $2 threads · $3 replies", [captured, requested || "?", replies]));
    $("#progress").hidden = !view || !requested;
    $("#progress").max = Math.max(1, requested);
    $("#progress").value = Math.min(captured, requested);
    const detail = isActive && !stopping ? String(view?.progress?.detail || "") : "";
    text("#detail", detail);
    $("#detail").hidden = !detail;
    const otherSource = view?.source && !sameChannel(view.source, context);
    $("#export-source").hidden = !otherSource;
    text("#export-source", otherSource ? t("savedExportSource", "Saved export: $1", [view.source.channel_name || view.source.channel_id]) : "");
    let status = "";
    if (clearing) status = t("clearingSavedExport", "Clearing saved export…");
    else if (stopping) status = t("stoppingKeepMessages", "Stopping and keeping captured messages…");
    else if (run && !run.id) status = t("preparingCollection", "Preparing collection…");
    else if (run?.saving) status = t("savingExport", "Saving export…");
    else if (isActive && !run) status = t("otherRunActive", "A collection is running in another Slack tab. You can follow or stop it here.");
    else if (isActive) status = lastProgress?.phase === "positioning" ? t("findingLatest", "Finding the latest messages…") : t("collectingMessages", "Collecting messages and replies…");
    else if (job?.state === "interrupted") status = hasData ? t("recoveredInterrupted", "Recovered partial export. Collection was interrupted.") : t("interruptedBeforeSaved", "Collection interrupted before any messages were saved.");
    else if (job && !hasData) status = t("noMessagesCollected", "No messages collected.");
    else if (job?.dataset?.status === "stopped") status = t("stoppedReady", "Stopped. Captured messages are ready.");
    else if (hasData) status = partial ? t("partialReady", "Partial export ready.") : recovered ? t("recoveredReady", "Recovered export. Ready to download.") : t("panelReady", "Ready to download.");
    else if (context?.channel_id && !contextReady) status = t("channelLoading", "Waiting for Slack to load this channel…");
    if (!isActive && downloading) status = t("requestingDownload", "Preparing download…");
    else if (actionMessage) status = actionMessage;
    text("#status", status);
    const messages = [...new Set([run ? "" : dataWarning, run ? "" : job?.error, ...warnings.values()].filter(Boolean))].join("\n");
    text("#warning", messages);
    $("#warning").hidden = !messages;
    $("#statusbox").hidden = !status && !messages && !view;
    text("#reopen", isActive ? t("exportCount", "Export: $1 / $2", [captured, requested || "?"]) : hasData ? t("threadsReady", "$1 threads ready", [captured]) : t("appTitle", "Slack export"));
    if (!panel.hidden && panel.contains(previousFocus) && !canFocus(previousFocus)) focus(isActive ? $("#stop") : hasData ? $("#json") : $("#count"));
  }

  async function request(message) {
    const response = await api.runtime.sendMessage(message);
    if (response?.ok !== true) throw new Error(response?.error || t("requestUnconfirmed", "The extension did not confirm the request."));
    return response;
  }
  const watcher = jobs.watch({
    request: () => request({ type: "SE_GET_JOB" }),
    onChange(next) {
      if (run || saveBlocked) return;
      // A delayed running snapshot must not replace our acknowledged final result.
      if (job?.id === next?.id && !jobs.active(job) && jobs.active(next)) return;
      if (job?.id !== next?.id || job?.state !== next?.state) actionMessage = "";
      updateJob(next, true);
      warning("load", "");
      render();
    },
    onError(error) { warning("load", t("savedExportLoadFailed", "Could not load the saved export. $1", [error.message])); render(); },
  });

  function refreshContext() {
    let current = null;
    try { current = globalThis.SlackExportDOM.channelContext(document, location); } catch (_) { /* A temporarily missing Slack view is reported on collection. */ }
    context = current;
    contextReady = Boolean(current?.channel_id && globalThis.SlackExportDOM.channelReady(document, location));
    detectedMode = format.resolveMode(current?.channel_id, "auto");
    if (run && !sameChannel(run.source, current)) stopRun("channel_changed");
    render();
  }
  const rootObserver = new MutationObserver(() => { if (!host.isConnected) reattach(); });
  function reattach() {
    const root = document.documentElement;
    if (root && !host.isConnected) root.appendChild(host);
    if (root && root !== observedRoot) { rootObserver.disconnect(); rootObserver.observe(root, { childList: true }); observedRoot = root; }
  }
  function show({ focus: takeFocus = true } = {}) {
    reattach();
    if (takeFocus) {
      const previous = shadow.activeElement || document.activeElement;
      if (previous === $("#reopen") || (previous && previous !== host && !panel.contains(previous))) opener = previous;
      panel.hidden = false;
      $("#reopen").hidden = true;
      minimizedTouched = true;
      savePreferences({ minimized: false });
    }
    refreshContext();
    if (!run && !saveBlocked) void watcher.refresh();
    if (takeFocus) focus(canFocus(lastPanelFocus) ? lastPanelFocus : active() ? $("#stop") : counts?.captured_threads ? $("#json") : $("#count"));
  }
  function minimize() {
    const hadFocus = panel.contains(shadow.activeElement);
    panel.hidden = true;
    $("#reopen").hidden = false;
    minimizedTouched = true;
    savePreferences({ minimized: true });
    if (hadFocus) focus(opener && opener !== document.body && opener !== document.documentElement && canFocus(opener) ? opener : $("#reopen"));
  }
  function contextChanged() { reattach(); refreshContext(); }

  function optionsFromForm() { return { count: Number($("#count").value), position: radio("position"), mode: detectedMode === "threads" ? radio("mode") : "auto", delayMs: Number($("#delay").value) }; }
  function safePreferences(value = {}) {
    return {
      count: Number.isInteger(value.count) && value.count >= 1 && value.count <= 1000 ? value.count : 10,
      position: ["latest", "current"].includes(value.position) ? value.position : "latest",
      mode: ["threads", "questions", "reviews"].includes(value.mode) ? value.mode : "threads",
      delayMs: Number.isInteger(value.delayMs) && value.delayMs >= 300 && value.delayMs <= 5000 && value.delayMs % 100 === 0 ? value.delayMs : 500,
      minimized: value.minimized === true,
    };
  }
  let preferencesReady;
  function savePreferences(patch = {}) {
    const validated = safePreferences(patch);
    for (const key of ["count", "position", "mode", "delayMs", "minimized"]) {
      if (Object.hasOwn(patch, key) && patch[key] === validated[key]) pendingPreferences[key] = patch[key];
    }
    if (!Object.keys(pendingPreferences).length) return;
    clearTimeout(preferencesTimer);
    preferencesTimer = setTimeout(() => {
      const changed = pendingPreferences;
      pendingPreferences = {};
      preferenceWrites = preferenceWrites.then(async () => {
        await preferencesReady;
        // The background merges only these fields under its shared write queue.
        // Opening an old panel must not overwrite another tab's newer options.
        await request({ type: "SE_SAVE_PREFERENCES", patch: changed });
        warning("preferences", "");
      }).catch(error => { warning("preferences", t("preferencesSaveFailed", "Your settings could not be saved. You can still collect messages. $1", [error.message])); render(); });
    }, 150);
  }
  preferencesReady = (async () => {
    try {
      const stored = api?.storage?.local?.get ? (await api.storage.local.get(preferenceKey))[preferenceKey] : null;
      const preferences = safePreferences(stored || {});
      if (!preferencesTouched) { $("#count").value = String(preferences.count); syncCount(); selectRadio("position", preferences.position); selectRadio("mode", preferences.mode); $("#delay").value = String(preferences.delayMs); updateDelay(); }
      if (autoload && !minimizedTouched && preferences.minimized) { panel.hidden = true; $("#reopen").hidden = false; }
    } catch (error) { warning("preferences", t("preferencesLoadFailed", "Saved settings are unavailable; the defaults are ready to use. $1", [error.message])); }
    render();
  })();

  function onProgress(event = {}) {
    lastProgress = { ...event };
    if (event.warning) warning("partial", t("partialTextWarning", "Some text could not be collected. Details will be included in the export."));
    if (queue && event.phase !== "done") queue.push();
    render();
  }
  function stopNote(reason) {
    if (reason === "channel_changed") return t("collector_channel_changed", "Slack changed channels or workspaces. The export stopped to keep conversations separate.");
    if (reason === "source_tab_reloaded") return t("collector_source_reloaded", "The Slack page was reloaded or left. Collection stopped; captured messages were kept.");
    return t("collector_stopped", "Stopped by you; collected messages were kept.");
  }
  function stopRun(reason = "user_stopped") {
    if (!run || run.stopping) return;
    run.stopping = true;
    run.reason = reason;
    actionMessage = "";
    if (reason !== "user_stopped") warning("route", stopNote(reason));
    collector?.stop(reason);
    render();
  }
  function emptyResult(source, options, error) {
    return { schema_version: "1.0", exported_at: new Date().toISOString(), source, selection: { requested_count: options.count, position: options.position, mode: options.mode }, status: "error", stop_reason: "collection_error", threads: [], warnings: [error] };
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (active() || clearing || !form.reportValidity()) return;
    refreshContext();
    if (!context?.channel_id) { actionMessage = t("openChannelToCollect", "Open a Slack channel to collect messages."); render(); return; }
    if (!contextReady) { actionMessage = t("channelLoading", "Waiting for Slack to load this channel…"); render(); return; }
    const options = optionsFromForm();
    if (!Number.isInteger(options.count) || options.count < 1 || options.count > 1000 || !["latest", "current"].includes(options.position) || !Number.isInteger(options.delayMs) || options.delayMs < 300 || options.delayMs > 5000 || options.delayMs % 100 !== 0) {
      actionMessage = t("invalidOptions", "Choose 1–1,000 messages and a wait of 300–5,000 ms."); render(); return;
    }
    watcher.pause();
    savePreferences();
    warnings.clear();
    actionMessage = "";
    lastProgress = null;
    collector = null;
    queue = null;
    ownedRunId = null;
    const source = { ...context };
    run = { id: null, source, options, stopping: false, reason: null, saving: false };
    render();
    let outcome = null;
    let runError = "";
    let finalSaved = false;
    try {
      const begin = await request({ type: "SE_RUN_BEGIN", source, options, pageId: globalThis.__SlackExportPageId });
      if (typeof begin.runId !== "string" || !begin.runId) throw new Error(t("missingCollectionId", "The extension did not assign a collection ID."));
      run.id = begin.runId;
      ownedRunId = run.id;
      saveBlocked = false;
      updateJob({ id: run.id, source, options, state: "running", dataset: null, progress: null });
      refreshContext();
      if (run.stopping) {
        // BEGIN may complete after Stop, navigation, or pagehide. Close its job
        // without starting any Slack scrolling, expansion, or thread clicks.
        const reason = run.reason || "user_stopped";
        const note = stopNote(reason);
        outcome = { ...emptyResult(source, options, note), status: reason === "user_stopped" ? "stopped" : "error", stop_reason: reason };
        lastProgress = { phase: "done", detail: note, collected: 0, requested: options.count, replies: 0 };
      } else {
        collector = new globalThis.SlackExportCollector({ onProgress });
        const id = run.id;
        queue = globalThis.SlackExportCheckpoints.create({
          capture() { const snapshot = collector?.getSnapshot?.(); return snapshot ? { dataset: snapshot, progress: lastProgress } : null; },
          send: checkpoint => request({ type: "SE_RUN_CHECKPOINT", runId: id, ...checkpoint }),
          onError(error) { if (run?.id === id) { warning("save", t("autosaveFailed", "Autosave failed. Keep this Slack tab open and download the result here if saving remains unavailable. $1", [error.message])); render(); } },
        });
        outcome = await collector.start(options);
      }
    } catch (error) {
      runError = error?.message || String(error);
      if (run.id) { outcome = collector?.getSnapshot?.() || emptyResult(source, options, runError); outcome = { ...outcome, status: outcome.threads.length ? "partial" : "error", stop_reason: "collection_error", warnings: [...new Set([...(outcome.warnings || []), runError])] }; lastProgress = { phase: "error", detail: runError }; }
      else { actionMessage = counts?.captured_threads ? t("beginFailedPrevious", "Could not start. Your previous export is still available.") : t("beginFailed", "Could not start collection."); warning("begin", runError); }
    } finally {
      const completedRun = run;
      if (completedRun.id) {
        if (["channel_changed", "source_tab_reloaded"].includes(completedRun.reason) && outcome) {
          const note = stopNote(completedRun.reason);
          outcome = { ...outcome, status: outcome.threads.length ? "partial" : "error", stop_reason: completedRun.reason, warnings: [...new Set([...(outcome.warnings || []), note])] };
        }
        completedRun.saving = true;
        render();
        await queue?.flush();
        try { await request({ type: "SE_RUN_END", runId: completedRun.id, dataset: outcome, progress: lastProgress, ...(runError ? { error: runError } : {}) }); warning("save", ""); finalSaved = true; }
        catch (error) { saveBlocked = true; warning("save", t("exportSaveFailed", "Could not save this export on this device. Download it here before closing this Slack tab. $1", [error.message])); }
        updateJob({ id: completedRun.id, source, options, state: outcome?.stop_reason === "source_tab_reloaded" ? "interrupted" : "finished", dataset: outcome, progress: lastProgress, error: outcome ? null : runError });
        warning("partial", "");
      }
      run = null;
      queue = null;
      // A download already in progress holds its own collector reference.
      // Otherwise the final dataset is sufficient; release the duplicate data.
      collector = null;
      actionMessage = completedRun.id ? "" : actionMessage;
      refreshContext();
      if (finalSaved || !saveBlocked) void watcher.resume();
    }
  });

  async function stop() {
    if (run) { stopRun(); return; }
    if (!jobs.active(job) || job.state === "stopping" || remoteStopId === job.id) return;
    const id = job.id;
    remoteStopId = id;
    actionMessage = "";
    watcher.pause();
    render();
    try { await request({ type: "SE_STOP", runId: id }); warning("stop", ""); }
    catch (error) { if (job?.id === id) { remoteStopId = null; warning("stop", t("stopFailed", "Could not stop collection. $1", [error.message])); } }
    render();
    void watcher.resume();
  }
  async function download() {
    if (downloading) return;
    const view = currentView();
    if (!view) return;
    const selectedId = view.id;
    const selectedCollector = run ? collector : null;
    const savedDataset = !run && counts ? job.dataset : null;
    if (selectedCollector ? !lastProgress?.collected : !savedDataset?.threads?.length) return;
    const selectedState = view.state;
    downloading = true;
    actionMessage = "";
    warning("download", "");
    render();
    try {
      await new Promise(resolve => setTimeout(resolve, 0));
      const raw = selectedCollector ? selectedCollector.getSnapshot() : savedDataset;
      const selected = jobs.snapshot(raw, selectedState);
      await request({ type: "SE_DOWNLOAD", text: format.toJSON(selected), filename: format.filename(selected), mime: "application/json" });
      if (!active() && currentView()?.id === selectedId) actionMessage = t("downloadRequested", "Export download requested.");
    } catch (error) { warning("download", t("downloadFailed", "Download failed. $1", [error.message])); }
    finally { downloading = false; render(); }
  }
  async function clear() {
    if (!job || active() || clearing) return;
    const id = job.id;
    clearing = true;
    watcher.pause();
    actionMessage = "";
    warning("clear", "");
    render();
    try {
      await request({ type: "SE_CLEAR_JOB", runId: id });
      if (job?.id === id) { updateJob(null); collector = null; ownedRunId = null; saveBlocked = false; warnings.clear(); actionMessage = t("savedExportCleared", "Saved export cleared."); }
    } catch (error) {
      // Clear explicitly releases this local result. If another run replaced it,
      // leave that newer saved run untouched and let the panel follow it.
      let replacement;
      try { replacement = (await request({ type: "SE_GET_JOB" })).job || null; }
      catch (_) { /* Preserve the local copy if the current job is unknown. */ }
      if (replacement !== undefined && replacement?.id !== id) {
        saveBlocked = false;
        collector = null;
        ownedRunId = null;
        warnings.clear();
        updateJob(replacement, true);
        actionMessage = replacement ? "" : t("savedExportCleared", "Saved export cleared.");
      } else warning("clear", t("clearSavedFailed", "Could not clear the saved export. $1", [error.message]));
    }
    finally { clearing = false; render(); if (!saveBlocked) void watcher.resume(); }
  }

  function panelInteraction(event) {
    if (!panel.hidden && panel.contains(event.target) && !minimizedTouched) {
      minimizedTouched = true;
      savePreferences({ minimized: false });
    }
  }
  shadow.addEventListener("pointerdown", panelInteraction);
  shadow.addEventListener("focusin", event => {
    panelInteraction(event);
    if (panel.contains(event.target) && event.target !== $("#minimize")) {
      lastPanelFocus = event.target;
      // Don't move a control under a pressed pointer.
      if (!event.target.matches(":active")) revealControl(event.target);
    }
  });
  shadow.addEventListener("keydown", event => { if (event.key === "Escape" && !event.defaultPrevented && !panel.hidden && panel.contains(event.target)) { event.preventDefault(); event.stopPropagation(); minimize(); } });
  function settingChanged(event) {
    preferencesTouched = true;
    updateSegments("position"); updateSegments("mode"); updateDelay();
    const input = event.target;
    if (input.id === "count-range") $("#count").value = input.value;
    else if (input.id === "count") syncCount();
    const field = ["count", "count-range"].includes(input.id) ? "count" : input.id === "delay" ? "delayMs" : ["position", "mode"].includes(input.name) ? input.name : null;
    if (field) savePreferences({ [field]: ["count", "delayMs"].includes(field) ? Number(input.value) : input.value });
  }
  $("#settings").addEventListener("input", settingChanged);
  $("#settings").addEventListener("change", settingChanged);
  $("#minimize").addEventListener("click", minimize);
  $("#reopen").addEventListener("click", () => show({ focus: true }));
  $("#stop").addEventListener("click", stop);
  $("#json").addEventListener("click", download);
  $("#clear").addEventListener("click", clear);
  api?.runtime?.onMessage?.addListener(message => {
    if (message?.type === "SE_SHOW") { if (message.focus !== false) warning("activation", message.activationWarning || ""); show({ focus: message.focus !== false }); return Promise.resolve({ ok: true }); }
    if (message?.type === "SE_CONTEXT_CHANGED") { contextChanged(); return Promise.resolve({ ok: true }); }
    if (["SE_RUN_STATUS", "SE_STOP_RUN"].includes(message?.type)) {
      if (!ownedRunId || message.runId !== ownedRunId) return Promise.resolve({ ok: false, error: t("wrongRunTab", "This collection does not belong to this Slack tab.") });
      if (message.type === "SE_STOP_RUN") { stopRun(); return Promise.resolve({ ok: true }); }
      return Promise.resolve({ ok: true, runId: ownedRunId, running: Boolean(run?.id === ownedRunId) });
    }
    return undefined;
  });
  api?.storage?.onChanged?.addListener((changes, area) => { if (area === "local" && Object.hasOwn(changes, "slackExportJob")) { storageVersion++; watcher.invalidate(); } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) contextChanged(); void watcher.visibilityChanged(); });
  window.addEventListener("popstate", contextChanged);
  window.addEventListener("hashchange", contextChanged);
  function startContextTimer() { clearInterval(contextTimer); contextTimer = setInterval(contextChanged, 1000); }
  window.addEventListener("pagehide", () => { stopRun("source_tab_reloaded"); clearInterval(contextTimer); watcher.pause(); rootObserver.disconnect(); observedRoot = null; });
  window.addEventListener("pageshow", () => { contextChanged(); startContextTimer(); if (!run && !saveBlocked) void watcher.resume(); });
  globalThis.SlackExportPanel = Object.freeze({ show, minimize, refresh: contextChanged, reattach });
  updateDelay();
  reattach();
  startContextTimer();
  show({ focus: !autoload });
})();
