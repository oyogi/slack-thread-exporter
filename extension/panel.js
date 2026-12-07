/* Local, in-page controls. Minimizing never interrupts collection. */
(() => {
  "use strict";
  if (globalThis.SlackExportPanel) { globalThis.SlackExportPanel.show(); return; }
  const api = globalThis.browser || globalThis.chrome;
  const format = globalThis.SlackExportFormat;
  const i18n = globalThis.SlackExportI18n;
  const t = i18n?.t || ((_key, fallback, values = []) => fallback.replace(/\$(\d+)/g, (match, index) => String(values[Number(index) - 1] ?? match)));
  const host = document.createElement("div");
  host.id = "slack-thread-exporter-panel";
  host.setAttribute("data-slack-exporter-root", "");
  const shadow = host.attachShadow({ mode: "closed" });
  shadow.innerHTML = `
    <style>
      :host { all: initial; position: fixed; top: 0; right: 0; z-index: 2147483646; color-scheme: light dark; --surface: #fff; --subtle: #f5f6f7; --text: #20252a; --muted: #626a73; --border: #d6dadd; --control-border: #868e96; --control: #fff; --hover: #eceff2; --primary: #2b3138; --primary-hover: #171c22; --primary-text: #fff; --focus: #386b9e; --track: #e4e8ec; }
      *, *::before, *::after { box-sizing: border-box; }
      .panel, .reopen { font: 14px/1.45 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: var(--text); }
      .panel { display: flex; flex-direction: column; width: 336px; max-width: 100vw; max-height: 100vh; max-height: 100dvh; overflow: hidden; background: var(--surface); border: 1px solid var(--border); border-radius: 0; }
      header { flex: 0 0 auto; display: flex; align-items: flex-start; gap: 8px; padding: 10px 8px 10px 14px; background: var(--subtle); border-bottom: 1px solid var(--border); }
      .heading { min-width: 0; flex: 1; padding-top: 2px; }
      h1 { margin: 0; font-size: 16px; line-height: 1.4; font-weight: 700; }
      .source, .hint { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
      .source { margin-top: 3px; font-weight: 500; }
      #mode-note { margin: 2px 0 0; }
      main { flex: 1 1 auto; min-height: 0; padding: 12px 14px 14px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
      fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
      label { display: block; margin: 12px 0 5px; font-size: 13px; font-weight: 650; }
      #settings > label:first-child { margin-top: 0; }
      input, select, button, summary { font: inherit; min-width: 44px; min-height: 44px; }
      input, select { display: block; width: 100%; padding: 10px; border: 1px solid var(--control-border); border-radius: 5px; background: var(--control); color: var(--text); }
      #count { min-height: 52px; font-size: 22px; font-variant-numeric: tabular-nums; }
      .hint { margin: 5px 0 0; }
      button { padding: 10px 12px; border: 1px solid var(--control-border); border-radius: 5px; background: var(--control); color: var(--text); font-weight: 650; cursor: pointer; transition: background-color 120ms ease, border-color 120ms ease; }
      button:hover:enabled:not([aria-disabled="true"]), summary:hover { background: var(--hover); }
      button:disabled, button[aria-disabled="true"] { color: var(--muted); cursor: default; }
      button[aria-busy="true"] { cursor: progress; }
      input:disabled, select:disabled { color: var(--muted); background: var(--subtle); }
      button:focus-visible, input:focus-visible, select:focus-visible, summary:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
      #minimize { flex: 0 0 44px; width: 44px; height: 44px; padding: 0; border-color: transparent; background: transparent; color: var(--muted); font-size: 24px; font-weight: 400; }
      #minimize:hover { background: var(--hover); color: var(--text); }
      .primary { width: 100%; border-color: var(--primary); background: var(--primary); color: var(--primary-text); }
      .primary:hover:enabled:not([aria-disabled="true"]) { background: var(--primary-hover); border-color: var(--primary-hover); }
      .primary:disabled { background: var(--subtle); border-color: var(--border); }
      .primary[aria-disabled="true"] { color: var(--primary-text); opacity: .75; }
      .actions { margin-top: 8px; }
      #stop { width: 100%; }
      details { margin-top: 6px; }
      summary { padding: 12px 0 10px; border-radius: 4px; color: var(--muted); font-size: 12px; cursor: pointer; }
      details label { margin-top: 2px; }
      .statusbox { margin-bottom: 12px; }
      .panel[data-state="idle"] .statusbox { margin-bottom: 0; }
      .status { white-space: pre-line; overflow-wrap: anywhere; font-size: 14px; font-weight: 650; }
      .summary { margin: 6px 0 0; color: var(--text); font-size: 13px; font-variant-numeric: tabular-nums; }
      progress { display: block; width: 100%; height: 6px; margin-top: 10px; border: 0; border-radius: 3px; overflow: hidden; background: var(--track); accent-color: var(--focus); }
      progress::-moz-progress-bar { background: var(--focus); }
      .detail { margin: 8px 0 0; color: var(--muted); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
      .warning { margin-top: 8px; padding-left: 8px; border-left: 2px solid var(--control-border); color: var(--muted); white-space: pre-line; overflow-wrap: anywhere; font-size: 12px; }
      .downloads { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; margin-bottom: 12px; }
      .downloads button { min-width: 0; }
      .downloads .hint { margin: 0; }
      #monitor { width: 100%; margin-bottom: 12px; }
      .run-note { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--border); line-height: 1.5; }
      .reopen { padding: 10px 12px; background: var(--surface); border: 1px solid var(--control-border); border-radius: 0; }
      [hidden] { display: none !important; }
      @media (prefers-color-scheme: dark) { :host { --surface: #202428; --subtle: #282d33; --text: #f0f2f4; --muted: #b6bec8; --border: #464e58; --control-border: #77828e; --control: #272d34; --hover: #353e48; --primary: #e1e7ee; --primary-hover: #fff; --primary-text: #20262d; --focus: #91bce8; --track: #414b56; } }
      @media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; } }
    </style>
    <section class="panel" aria-labelledby="title" data-state="idle">
      <header><div class="heading"><h1 id="title" data-i18n="appTitle">Slack export</h1><div class="source" id="source"></div><p class="hint" id="mode-note"></p></div><button type="button" id="minimize" aria-label="Minimize Slack export" data-i18n-aria-label="minimizeExport" title="Minimize" data-i18n-title="minimize">−</button></header>
      <main>
        <div class="statusbox" id="statusbox"><div id="status" class="status" role="status" aria-live="polite" aria-atomic="true"></div><p id="summary" class="summary" hidden></p><progress id="progress" value="0" max="10" hidden aria-label="Messages collected" data-i18n-aria-label="messagesCollected"></progress><p id="detail" class="detail" hidden></p><div id="warning" class="warning" hidden></div><p id="export-source" class="hint" hidden></p></div>
        <div class="downloads" id="downloads" aria-label="Download export" data-i18n-aria-label="downloadExport" hidden><button type="button" class="primary" id="json" data-i18n="downloadExport">Download export</button><p class="hint" data-i18n="jsonHint">JSON with messages and replies.</p></div>
        <button type="button" id="monitor" data-i18n="openProgress" hidden>Open progress</button>
        <form id="form">
          <fieldset id="settings">
            <label for="count" data-i18n="messagesLabel">Messages</label><input id="count" name="count" type="number" inputmode="numeric" min="1" max="1000" step="1" value="10" aria-describedby="count-note" required><p class="hint" id="count-note" data-i18n="countHint">1–1,000 main messages. Replies included.</p>
            <label for="position" data-i18n="startFrom">Start from</label><select id="position"><option value="latest" data-i18n="latestThenOlder">Latest messages, then older</option><option value="current" data-i18n="currentThenOlder">Current position, then older</option></select>
            <div id="mode-field" hidden><label for="mode" data-i18n="structureLabel">Structure</label><select id="mode"><option value="threads" data-i18n="modeThreads">Messages + replies</option><option value="questions" data-i18n="modeQuestions">Questions + answers</option><option value="reviews" data-i18n="modeReviews">Tasks + review feedback</option></select></div>
            <details id="loading-options"><summary data-i18n="loadingOptions">Loading options</summary><label for="delay" data-i18n="waitPerStep">Wait per step (ms)</label><input id="delay" type="number" inputmode="numeric" min="300" max="5000" step="100" value="900" required><p class="hint" data-i18n="slowSlackHint">Increase if Slack loads slowly.</p></details>
          </fieldset>
          <div class="actions"><button class="primary" id="start" type="submit" data-i18n="collect">Collect</button><button id="stop" type="button" data-i18n="stopKeepPartial" hidden>Stop &amp; keep partial</button></div>
        </form>
        <p class="hint run-note" data-i18n="panelRunHint">Keep Slack open. Progress opens in another tab; your last export stays saved locally.</p>
      </main>
    </section>
    <button type="button" id="reopen" class="reopen" data-i18n="appTitle" hidden>Slack export</button>`;
  i18n?.localize(shadow);
  host.lang = i18n?.language || "en";
  document.documentElement.appendChild(host);

  const nodes = new Map();
  const $ = (selector) => {
    if (!nodes.has(selector)) nodes.set(selector, shadow.querySelector(selector));
    return nodes.get(selector);
  };
  const panel = $(".panel");
  const form = $("#form");
  let collector = null;
  let dataset = null;
  let running = false;
  let stopping = false;
  let lastContext = null;
  let runSource = null;
  let detectedMode = "threads";
  let opener = null;
  let lastPanelFocus = null;
  let runId = null;
  let runEpoch = 0;
  let checkpointQueue = null;
  let lastProgress = null;
  let detailWarning = "";
  const serviceWarnings = new Map();

  function setText(node, value) {
    const text = String(value ?? "");
    if (node.textContent !== text) node.textContent = text;
  }

  function threadSummary(captured, requested, replies) {
    return replies === 1 ? t("threadSummaryOneReply", "$1 / $2 threads · $3 reply", [captured, requested, replies]) : t("threadSummary", "$1 / $2 threads · $3 replies", [captured, requested, replies]);
  }

  function setState(state) { panel.dataset.state = state; }

  function status(message) {
    $("#statusbox").hidden = !message;
    if ($("#status").textContent !== String(message ?? "")) detail("");
    setText($("#status"), message);
  }

  function detail(message) {
    const value = String(message || "").trim();
    setText($("#detail"), value);
    $("#detail").hidden = !value || value === $("#status").textContent;
  }

  function busy(button, active, label, idleLabel) {
    if (active) {
      button.setAttribute("aria-busy", "true");
      button.setAttribute("aria-disabled", "true");
    } else {
      button.removeAttribute("aria-busy");
      button.removeAttribute("aria-disabled");
    }
    setText(button, active ? label : idleLabel);
  }

  function renderWarnings() {
    const text = [...new Set([detailWarning, ...serviceWarnings.values()].filter(Boolean))].join("\n");
    setText($("#warning"), text);
    $("#warning").hidden = !text;
    if (text) $("#statusbox").hidden = false;
  }

  function warning(message) { detailWarning = message || ""; renderWarnings(); }

  function serviceWarning(key, message) {
    if (message) serviceWarnings.set(key, message);
    else serviceWarnings.delete(key);
    renderWarnings();
  }

  async function request(message) {
    const result = await api.runtime.sendMessage(message);
    if (result?.ok !== true) throw new Error(result?.error || t("requestUnconfirmed", "The extension did not confirm the request."));
    return result;
  }

  function createCheckpointQueue(id) {
    return globalThis.SlackExportCheckpoints.create({
      capture() {
        const snapshot = collector?.getSnapshot?.();
        return snapshot ? { dataset: snapshot, progress: lastProgress } : null;
      },
      send: checkpoint => request({ type: "SE_RUN_CHECKPOINT", runId: id, ...checkpoint }),
      onError(error) {
        if (runId === id) serviceWarning("save", t("autosaveFailed", "Autosave failed. Keep this Slack tab open and download the result here if saving remains unavailable. $1", [error.message]));
      },
    });
  }

  async function openMonitor(ownerId = runId) {
    const button = $("#monitor");
    if (button.getAttribute("aria-busy") === "true") return;
    busy(button, true, t("openingProgress", "Opening progress…"));
    try {
      await request({ type: "SE_OPEN_MONITOR" });
      if (ownerId === runId) serviceWarning("monitor", "");
    } catch (error) {
      if (ownerId === runId) serviceWarning("monitor", t("monitorOpenFailed", "Could not open the progress tab. Collection can continue here. $1", [error.message]));
    } finally { busy(button, false, "", t("openProgress", "Open progress")); }
  }

  function refreshContext() {
    let current = null;
    try { current = globalThis.SlackExportDOM.channelContext(document, location); }
    catch { /* A temporarily missing Slack pane is handled at collection time. */ }
    if (!running && current?.channel_id !== lastContext?.channel_id) $("#mode").value = "threads";
    lastContext = current;
    const displayed = running ? runSource : current;
    detectedMode = format.resolveMode(displayed?.channel_id, "auto");
    const known = detectedMode !== "threads";
    setText($("#source"), displayed?.channel_name || displayed?.channel_id || t("openSlackChannel", "Open a Slack channel."));
    $("#mode-field").hidden = known;
    $("#mode").disabled = running || known;
    $("#mode-note").hidden = !known;
    setText($("#mode-note"), detectedMode === "questions" ? t("modeQuestions", "Questions + answers") : detectedMode === "reviews" ? t("modeReviews", "Tasks + review feedback") : "");
    if (!running) $("#start").disabled = !current?.channel_id;
    const otherSource = dataset && !running && dataset.source?.channel_id !== current?.channel_id;
    $("#export-source").hidden = !otherSource;
    if (otherSource) setText($("#export-source"), t("savedExportSource", "Saved export: $1", [dataset.source?.channel_name || dataset.source?.channel_id || t("previousChannel", "previous channel")]));
  }

  function canFocus(node) {
    return node?.isConnected && !node.disabled && !node.closest("[hidden]") && node.getClientRects().length > 0;
  }

  function focus(node) {
    if (!canFocus(node)) return;
    node.focus({ preventScroll: true });
    if (panel.contains(node)) {
      const viewport = $("main").getBoundingClientRect();
      const rect = node.getBoundingClientRect();
      if (rect.top < viewport.top || rect.bottom > viewport.bottom) node.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    }
  }

  function show() {
    const active = shadow.activeElement || document.activeElement;
    if (active === $("#reopen") || (active && active !== host && !panel.contains(active))) opener = active;
    panel.hidden = false;
    $("#reopen").hidden = true;
    refreshContext();
    const target = canFocus(lastPanelFocus) ? lastPanelFocus : running ? $("#stop") : dataset?.threads?.length ? $("#json") : $("#count");
    focus(target);
  }

  function minimize() {
    const hadFocus = panel.contains(shadow.activeElement);
    panel.hidden = true;
    $("#reopen").hidden = false;
    if (!hadFocus) return;
    if (opener && opener !== document.body && opener !== document.documentElement && canFocus(opener)) focus(opener);
    else focus($("#reopen"));
  }

  function setRunning(value) {
    const previousFocus = shadow.activeElement;
    const transferFocus = value ? form.contains(previousFocus) : previousFocus === $("#stop");
    running = value;
    $("#settings").disabled = value;
    $("#settings").hidden = value;
    $("#start").hidden = value;
    $("#stop").hidden = !value;
    $("#stop").removeAttribute("aria-disabled");
    setText($("#stop"), t("stopKeepPartial", "Stop & keep partial"));
    if (!value) {
      stopping = false;
      refreshContext();
      setText($("#start"), dataset?.threads?.length ? t("collectAgain", "Collect again") : t("collect", "Collect"));
    }
    if (transferFocus && !panel.hidden) focus(value ? $("#stop") : dataset?.threads?.length ? $("#json") : $("#count"));
  }

  function onProgress(event = {}) {
    lastProgress = { ...event };
    if (!stopping && event.phase !== "done") {
      status(event.phase === "positioning" ? t("findingLatest", "Finding the latest messages…") : t("collectingMessages", "Collecting messages and replies…"));
      detail(event.phase === "positioning" ? "" : event.detail);
    }
    const collected = Math.max(0, Number(event.collected || 0));
    const requested = Math.max(1, Number(event.requested || $("#count").value));
    $("#progress").max = requested;
    $("#progress").value = Math.min(collected, requested);
    $("#progress").hidden = false;
    $("#summary").hidden = false;
    setText($("#summary"), threadSummary(collected, requested, Number(event.replies || 0)));
    setText($("#reopen"), t("exportCount", "Export: $1 / $2", [collected, requested]));
    if (event.warning) warning(t("partialTextWarning", "Some text could not be collected. Details will be included in the export."));
    if (checkpointQueue && event.phase !== "done") {
      checkpointQueue.push();
    }
  }

  function showResult(raw) {
    dataset = format.enrich(raw);
    const c = dataset.counts;
    $("#summary").hidden = false;
    setText($("#summary"), threadSummary(c.captured_threads, c.requested_threads ?? "?", c.captured_replies));
    $("#progress").max = Math.max(1, c.requested_threads || c.captured_threads);
    $("#progress").value = c.captured_threads;
    $("#progress").hidden = !c.captured_threads;
    $("#downloads").hidden = !c.captured_threads;
    const unverified = c.partial_threads + c.unknown_threads;
    const notes = [...(dataset.warnings || [])];
    if (unverified) notes.unshift(t("unverifiedThreads", "Threads with missing or unverified replies: $1. The export includes details.", [unverified]));
    if (dataset.status !== "complete" && dataset.status !== "stopped" && dataset.stop_reason && !notes.length) notes.push(format.runNote(dataset.stop_reason));
    warning([...new Set(notes)].join("\n"));
    if (!c.captured_threads) {
      setState(dataset.status === "error" ? "error" : "empty");
      status(dataset.status === "stopped" ? t("stoppedBeforeMessages", "Stopped before any messages were collected.") : t("noMessagesCollected", "No messages collected."));
      if (!notes.length) warning(t("checkChannelMessages", "Check that the channel's messages are visible, then try again."));
    } else if (dataset.status === "complete") {
      setState("complete");
      status(t("panelReady", "Ready to download."));
    } else if (dataset.status === "stopped") {
      setState("stopped");
      status(t("stoppedReady", "Stopped. Captured messages are ready."));
    } else {
      setState("partial");
      status(t("partialReady", "Partial export ready."));
    }
    setText($("#reopen"), c.captured_threads ? t("threadsReady", "$1 threads ready", [c.captured_threads]) : t("appTitle", "Slack export"));
  }

  form.addEventListener("invalid", (event) => {
    if (event.target === $("#delay")) $("#loading-options").open = true;
  }, true);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (running || !form.reportValidity()) return;
    refreshContext();
    if (!lastContext?.channel_id) { setState("empty"); status(t("openChannelToCollect", "Open a Slack channel to collect messages.")); return; }
    const count = Number($("#count").value);
    const delayMs = Number($("#delay").value);
    if (!Number.isInteger(count) || count < 1 || count > 1000 || !Number.isInteger(delayMs) || delayMs < 300 || delayMs > 5000) {
      setState("error");
      status(t("invalidOptions", "Choose 1–1,000 messages and a wait of 300–5,000 ms."));
      return;
    }
    const options = { count, position: $("#position").value, mode: detectedMode === "threads" ? $("#mode").value : "auto", delayMs };
    runSource = { ...lastContext };
    const previousDataset = dataset;
    runEpoch += 1;
    runId = null;
    checkpointQueue = null;
    lastProgress = null;
    serviceWarnings.clear();
    $("#downloads").hidden = true;
    $("#export-source").hidden = true;
    warning("");
    $("#progress").value = 0;
    $("#progress").max = count;
    $("#progress").hidden = false;
    $("#summary").hidden = true;
    setState("loading");
    setRunning(true);
    status(t("preparingCollection", "Preparing collection…"));
    collector = null;
    let outcome = null;
    let runError = "";
    try {
      const begin = await request({ type: "SE_RUN_BEGIN", source: runSource, options });
      if (typeof begin.runId !== "string" || !begin.runId) throw new Error(t("missingCollectionId", "The extension did not assign a collection ID."));
      runId = begin.runId;
      dataset = null;
      checkpointQueue = createCheckpointQueue(runId);
      $("#monitor").hidden = false;
      collector = new globalThis.SlackExportCollector({ onProgress });
      // Begin work in this same Slack tab before opening the separate monitor.
      // In particular, the current-position choice must not navigate Slack.
      const task = collector.start(options);
      if (stopping) collector.stop();
      void openMonitor(runId);
      outcome = await task;
    } catch (error) {
      runError = error?.message || String(error);
      if (runId) {
        const snapshot = collector?.getSnapshot?.();
        if (snapshot) outcome = { ...snapshot, status: "error", stop_reason: runError, warnings: [...(snapshot.warnings || []), runError] };
        lastProgress = { phase: "error", detail: runError };
      } else {
        // A refused begin must not discard an export that is still in memory.
        if (previousDataset) showResult(previousDataset);
        setState("error");
        status(previousDataset?.threads?.length ? t("beginFailedPrevious", "Could not start. Your previous export is still available.") : t("beginFailed", "Could not start collection."));
        warning(runError);
        $("#progress").hidden = true;
        setText($("#reopen"), t("needsAttention", "Slack export — needs attention"));
      }
    } finally {
      if (runId) {
        status(t("savingExport", "Saving export…"));
        try { await checkpointQueue?.flush(); }
        catch (error) { serviceWarning("save", t("autosaveFlushFailed", "Autosave failed. Keep this tab open. $1", [error.message])); }
        try {
          await request({ type: "SE_RUN_END", runId, dataset: outcome, progress: lastProgress, ...(runError ? { error: runError } : {}) });
          serviceWarning("save", "");
        } catch (error) {
          serviceWarning("save", t("exportSaveFailed", "Could not save this export on this device. Download it here before closing this Slack tab. $1", [error.message]));
        }
        checkpointQueue = null;
        if (outcome) showResult(outcome);
        else {
          setState("error");
          status(t("couldNotCollect", "Could not collect messages."));
          warning(runError || t("collectionStoppedEmpty", "Collection stopped before any messages were captured."));
          $("#progress").hidden = true;
          setText($("#reopen"), t("needsAttention", "Slack export — needs attention"));
        }
      }
      setRunning(false);
    }
  });

  function stopRun() {
    if (!running || stopping) return;
    stopping = true;
    // Keep focus on the control while stopping; a disabled button loses focus.
    $("#stop").setAttribute("aria-disabled", "true");
    setText($("#stop"), t("stopping", "Stopping…"));
    status(t("stoppingKeepMessages", "Stopping and keeping captured messages…"));
    collector?.stop();
  }
  $("#stop").addEventListener("click", stopRun);

  async function download() {
    if (!dataset) return;
    const button = $("#json");
    if (button.getAttribute("aria-busy") === "true") return;
    const selectedDataset = dataset;
    busy(button, true, t("requestingDownload", "Preparing download…"));
    status(t("requestingDownload", "Preparing download…"));
    try {
      await new Promise(resolve => setTimeout(resolve, 0));
      const text = format.toJSON(selectedDataset);
      const result = await api.runtime.sendMessage({ type: "SE_DOWNLOAD", text, filename: format.filename(selectedDataset), mime: "application/json" });
      if (result?.ok === false || result?.error) throw new Error(result.error || t("downloadCouldNotStart", "The download could not be started."));
      if (dataset === selectedDataset) status(t("downloadRequested", "Export download requested."));
    } catch (error) {
      if (dataset === selectedDataset) {
        status(t("downloadFailedAvailable", "Download could not start. Your export is still available."));
        warning(error?.message || String(error));
      } else serviceWarning("download", t("downloadFailed", "Download failed. $1", [error?.message || String(error)]));
    } finally { busy(button, false, "", t("downloadExport", "Download export")); }
  }

  shadow.addEventListener("focusin", (event) => {
    if (panel.contains(event.target) && event.target !== $("#minimize")) lastPanelFocus = event.target;
  });
  shadow.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented && !panel.hidden && panel.contains(event.target)) {
      event.preventDefault();
      event.stopPropagation();
      minimize();
    }
  });
  $("#mode").addEventListener("change", refreshContext);
  $("#minimize").addEventListener("click", minimize);
  $("#reopen").addEventListener("click", show);
  $("#json").addEventListener("click", download);
  $("#monitor").addEventListener("click", () => { void openMonitor(); });
  api?.runtime?.onMessage?.addListener((message) => {
    if (message?.type === "SE_SHOW") { show(); return Promise.resolve({ ok: true }); }
    if (message?.type === "SE_RUN_STATUS" || message?.type === "SE_STOP_RUN") {
      if (!runId || message.runId !== runId) return Promise.resolve({ ok: false, error: t("wrongRunTab", "This collection does not belong to this Slack tab.") });
      if (message.type === "SE_STOP_RUN") { stopRun(); return Promise.resolve({ ok: true }); }
      // Remain alive through the final checkpoint flush and END acknowledgement.
      return Promise.resolve({ ok: true, runId, running });
    }
    return undefined;
  });
  // Slack navigates without reloading the document. Refresh only an idle,
  // visible panel; never change the active collection's source or take focus.
  const contextTimer = setInterval(() => {
    if (!host.isConnected) { clearInterval(contextTimer); return; }
    if (!running && !panel.hidden && !document.hidden) refreshContext();
  }, 1000);
  globalThis.SlackExportPanel = Object.freeze({ show, minimize });
  show();

  async function restoreSavedExport() {
    const epoch = runEpoch;
    try {
      const response = await request({ type: "SE_GET_JOB" });
      if (runEpoch !== epoch || running) return;
      const job = response.job;
      if (!job) return;
      $("#monitor").hidden = false;
      if (["finished", "interrupted"].includes(job.state) && Array.isArray(job.dataset?.threads)) {
        const restored = job.state === "interrupted" ? {
          ...job.dataset,
          status: "partial",
          warnings: [...(job.dataset.warnings || []), job.error || t("recoveredOnlySaved", "Collection was interrupted; only saved messages were recovered.")],
        } : job.dataset;
        showResult(restored);
        if (restored.threads.length) status(job.state === "interrupted" ? t("recoveredInterrupted", "Recovered partial export. Collection was interrupted.") : t("recoveredReady", "Recovered export. Ready to download."));
        refreshContext();
        setText($("#start"), restored.threads.length ? t("collectAgain", "Collect again") : t("collect", "Collect"));
      } else if (["running", "stopping"].includes(job.state)) {
        status(t("otherRunActive", "A collection is running in another Slack tab. Open progress to follow it."));
      } else if (job.error) {
        setState("error");
        status(t("savedCollectionEmpty", "The saved collection ended before messages were captured."));
        warning(job.error);
      }
    } catch (error) {
      if (runEpoch === epoch && !running) serviceWarning("load", t("savedExportLoadFailed", "Could not load the saved export. $1", [error.message]));
    }
  }
  void restoreSavedExport();
})();
