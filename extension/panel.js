/* Local, in-page controls. Minimizing never interrupts collection. */
(() => {
  "use strict";
  if (globalThis.SlackExportPanel) { globalThis.SlackExportPanel.show(); return; }
  const api = globalThis.browser || globalThis.chrome;
  const format = globalThis.SlackExportFormat;
  const host = document.createElement("div");
  host.id = "slack-thread-exporter-panel";
  host.setAttribute("data-slack-exporter-root", "");
  const shadow = host.attachShadow({ mode: "closed" });
  shadow.innerHTML = `
    <style>
      :host { all: initial; position: fixed; top: 64px; right: 8px; z-index: 2147483646; color-scheme: light; }
      *, *::before, *::after { box-sizing: border-box; }
      .panel, .reopen { font: 14px/1.4 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #242424; }
      .panel { width: 336px; max-width: calc(100vw - 16px); max-height: calc(100vh - 80px); max-height: calc(100dvh - 80px); overflow: auto; background: #fff; border: 1px solid #bdbdbd; border-radius: 6px; }
      header { display: flex; align-items: flex-start; gap: 8px; padding: 8px 8px 8px 12px; border-bottom: 1px solid #dedede; }
      .heading { min-width: 0; flex: 1; padding-top: 3px; }
      h1 { margin: 0; font-size: 16px; line-height: 1.4; font-weight: 650; }
      .source, .hint { color: #616161; font-size: 12px; overflow-wrap: anywhere; }
      .source { margin-top: 2px; }
      #mode-note { margin: 2px 0 0; }
      main { padding: 10px 12px 12px; }
      fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
      label { display: block; margin: 8px 0 4px; font-size: 13px; font-weight: 600; }
      #settings > label:first-child { margin-top: 0; }
      input, select, button, summary { font: inherit; min-width: 44px; min-height: 44px; }
      input, select { display: block; width: 100%; padding: 10px; border: 1px solid #bdbdbd; border-radius: 4px; background: #fff; color: #242424; }
      #count { min-height: 52px; font-size: 20px; }
      .hint { margin: 4px 0 0; }
      button { padding: 10px 12px; border: 1px solid #bdbdbd; border-radius: 4px; background: #fff; color: #242424; font-weight: 600; cursor: pointer; }
      button:hover:enabled, summary:hover { background: #f1f1f1; }
      button:disabled, button[aria-disabled="true"] { color: #757575; cursor: default; }
      input:disabled, select:disabled { color: #757575; background: #f5f5f5; }
      button:focus-visible, input:focus-visible, select:focus-visible, summary:focus-visible { outline: 2px solid #386b9e; outline-offset: 2px; }
      #minimize { flex: 0 0 44px; width: 44px; height: 44px; padding: 0; border-color: transparent; font-size: 24px; font-weight: 400; }
      .primary { width: 100%; border-color: #383838; background: #383838; color: #fff; }
      .primary:hover:enabled { background: #222; }
      .primary:disabled { background: #ededed; border-color: #d0d0d0; }
      .actions { margin-top: 8px; }
      #stop { width: 100%; }
      details { margin-top: 4px; }
      summary { padding: 12px 0 10px; color: #616161; font-size: 12px; cursor: pointer; }
      details label { margin-top: 0; }
      .statusbox { margin-bottom: 10px; }
      .panel[data-state="idle"] .statusbox { margin-bottom: 0; }
      .status { white-space: pre-line; overflow-wrap: anywhere; font-size: 13px; }
      .summary { margin: 4px 0 0; color: #616161; font-size: 12px; }
      progress { display: block; width: 100%; height: 6px; margin-top: 8px; accent-color: #386b9e; }
      .warning { margin-top: 6px; color: #616161; white-space: pre-line; overflow-wrap: anywhere; font-size: 12px; }
      .downloads { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px; margin-bottom: 12px; }
      .downloads button { min-width: 0; }
      .reopen { padding: 10px 12px; background: #fff; border: 1px solid #bdbdbd; border-radius: 4px; }
      [hidden] { display: none !important; }
      @media (max-height: 600px) { :host { top: 8px; } .panel { max-height: calc(100vh - 16px); max-height: calc(100dvh - 16px); } }
    </style>
    <section class="panel" aria-labelledby="title" data-state="idle">
      <header><div class="heading"><h1 id="title">Slack export</h1><div class="source" id="source"></div><p class="hint" id="mode-note"></p></div><button type="button" id="minimize" aria-label="Minimize Slack export" title="Minimize">−</button></header>
      <main>
        <div class="statusbox" id="statusbox"><div id="status" class="status" role="status" aria-live="polite" aria-atomic="true"></div><p id="summary" class="summary" hidden></p><progress id="progress" value="0" max="10" hidden aria-label="Messages collected"></progress><div id="warning" class="warning" hidden></div><p id="export-source" class="hint" hidden></p></div>
        <div class="downloads" id="downloads" aria-label="Download export" hidden><button type="button" id="markdown" aria-label="Download Markdown">Markdown</button><button type="button" id="json" aria-label="Download JSON">JSON</button></div>
        <form id="form">
          <fieldset id="settings">
            <label for="count">Messages</label><input id="count" name="count" type="number" inputmode="numeric" min="1" max="1000" step="1" value="10" aria-describedby="count-note" required><p class="hint" id="count-note">1–1,000 main messages. Replies included.</p>
            <label for="position">Start from</label><select id="position"><option value="latest">Latest messages, then older</option><option value="current">Current position, then older</option></select>
            <div id="mode-field" hidden><label for="mode">Format</label><select id="mode"><option value="threads">Messages + replies</option><option value="questions">Questions + answers</option><option value="reviews">Tasks + review feedback</option></select></div>
            <details id="loading-options"><summary>Loading options</summary><label for="delay">Wait per step (ms)</label><input id="delay" type="number" inputmode="numeric" min="300" max="5000" step="100" value="900" required><p class="hint">Increase if Slack loads slowly.</p></details>
          </fieldset>
          <div class="actions"><button class="primary" id="start" type="submit">Collect</button><button id="stop" type="button" hidden>Stop &amp; keep partial</button></div>
        </form>
      </main>
    </section>
    <button type="button" id="reopen" class="reopen" hidden>Slack export</button>`;
  document.documentElement.appendChild(host);

  const $ = (selector) => shadow.querySelector(selector);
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

  function setText(node, value) {
    const text = String(value ?? "");
    if (node.textContent !== text) node.textContent = text;
  }

  function setState(state) { panel.dataset.state = state; }

  function status(message) {
    $("#statusbox").hidden = !message;
    setText($("#status"), message);
  }

  function warning(message) {
    setText($("#warning"), message || "");
    $("#warning").hidden = !message;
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
    setText($("#source"), displayed?.channel_name || displayed?.channel_id || "Open a Slack channel.");
    $("#mode-field").hidden = known;
    $("#mode").disabled = running || known;
    $("#mode-note").hidden = !known;
    setText($("#mode-note"), detectedMode === "questions" ? "Questions + answers" : detectedMode === "reviews" ? "Tasks + review feedback" : "");
    if (!running) $("#start").disabled = !current?.channel_id;
    const otherSource = dataset && !running && dataset.source?.channel_id !== current?.channel_id;
    $("#export-source").hidden = !otherSource;
    if (otherSource) setText($("#export-source"), `Saved export: ${dataset.source?.channel_name || dataset.source?.channel_id || "previous channel"}`);
  }

  function canFocus(node) {
    return node?.isConnected && !node.disabled && !node.closest("[hidden]") && node.getClientRects().length > 0;
  }

  function focus(node) {
    if (canFocus(node)) node.focus({ preventScroll: true });
  }

  function show() {
    const active = shadow.activeElement || document.activeElement;
    if (active === $("#reopen") || (active && active !== host && !panel.contains(active))) opener = active;
    panel.hidden = false;
    $("#reopen").hidden = true;
    refreshContext();
    const target = canFocus(lastPanelFocus) ? lastPanelFocus : running ? $("#stop") : dataset?.threads?.length ? $("#markdown") : $("#count");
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
    setText($("#stop"), "Stop & keep partial");
    if (!value) {
      stopping = false;
      refreshContext();
      setText($("#start"), dataset?.threads?.length ? "Collect again" : "Collect");
    }
    if (transferFocus && !panel.hidden) focus(value ? $("#stop") : dataset?.threads?.length ? $("#markdown") : $("#count"));
  }

  function onProgress(event = {}) {
    if (!stopping && event.phase !== "done") {
      status(event.phase === "positioning" ? "Finding the latest messages…" : "Collecting messages and replies…");
    }
    const collected = Math.max(0, Number(event.collected || 0));
    const requested = Math.max(1, Number(event.requested || $("#count").value));
    $("#progress").max = requested;
    $("#progress").value = Math.min(collected, requested);
    $("#progress").hidden = false;
    $("#summary").hidden = false;
    setText($("#summary"), `${collected} / ${requested} threads · ${Number(event.replies || 0)} replies`);
    setText($("#reopen"), `Export: ${collected} / ${requested}`);
    if (event.warning) warning("Some text could not be collected. Details will be included in the export.");
  }

  function showResult(raw) {
    dataset = format.enrich(raw);
    const c = dataset.counts;
    $("#summary").hidden = false;
    setText($("#summary"), `${c.captured_threads} / ${c.requested_threads ?? "?"} threads · ${c.captured_replies} replies`);
    $("#progress").value = c.captured_threads;
    $("#progress").hidden = !c.captured_threads;
    $("#downloads").hidden = !c.captured_threads;
    const unverified = c.partial_threads + c.unknown_threads;
    const notes = [...(dataset.warnings || [])];
    if (unverified) notes.unshift(`${unverified} thread${unverified === 1 ? " has" : "s have"} missing or unverified replies. The export includes details.`);
    if (dataset.status !== "complete" && dataset.status !== "stopped" && dataset.stop_reason && !notes.length) notes.push(format.runNote(dataset.stop_reason));
    warning([...new Set(notes)].join("\n"));
    if (!c.captured_threads) {
      setState(dataset.status === "error" ? "error" : "empty");
      status(dataset.status === "stopped" ? "Stopped before any messages were collected." : "No messages collected.");
      if (!notes.length) warning("Check that the channel's messages are visible, then try again.");
    } else if (dataset.status === "complete") {
      setState("complete");
      status("Ready to download.");
    } else if (dataset.status === "stopped") {
      setState("stopped");
      status("Stopped. Captured messages are ready.");
    } else {
      setState("partial");
      status("Partial export ready.");
    }
    setText($("#reopen"), c.captured_threads ? `${c.captured_threads} threads ready` : "Slack export");
  }

  form.addEventListener("invalid", (event) => {
    if (event.target === $("#delay")) $("#loading-options").open = true;
  }, true);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (running || !form.reportValidity()) return;
    refreshContext();
    if (!lastContext?.channel_id) { setState("empty"); status("Open a Slack channel to collect messages."); return; }
    const count = Number($("#count").value);
    const delayMs = Number($("#delay").value);
    if (!Number.isInteger(count) || count < 1 || count > 1000 || !Number.isInteger(delayMs) || delayMs < 300 || delayMs > 5000) {
      setState("error");
      status("Choose 1–1,000 messages and a wait of 300–5,000 ms.");
      return;
    }
    const options = { count, position: $("#position").value, mode: detectedMode === "threads" ? $("#mode").value : "auto", delayMs };
    runSource = { ...lastContext };
    dataset = null;
    $("#downloads").hidden = true;
    $("#export-source").hidden = true;
    warning("");
    $("#progress").value = 0;
    $("#progress").max = count;
    $("#progress").hidden = false;
    $("#summary").hidden = true;
    setState("loading");
    setRunning(true);
    status("Starting… Keep this tab open while messages load.");
    collector = null;
    try {
      collector = new globalThis.SlackExportCollector({ onProgress });
      showResult(await collector.start(options));
    } catch (error) {
      const snapshot = collector?.getSnapshot?.();
      if (snapshot?.threads?.length) showResult({ ...snapshot, status: "error", stop_reason: error?.message || String(error) });
      else {
        setState("error");
        status("Could not collect messages.");
        warning(error?.message || String(error));
        $("#progress").hidden = true;
        setText($("#reopen"), "Slack export — needs attention");
      }
    } finally { setRunning(false); }
  });

  $("#stop").addEventListener("click", () => {
    if (!collector || !running || stopping) return;
    stopping = true;
    // Keep focus on the control while stopping; a disabled button loses focus.
    $("#stop").setAttribute("aria-disabled", "true");
    setText($("#stop"), "Stopping…");
    status("Stopping and keeping captured messages…");
    collector.stop();
  });

  async function download(fileFormat) {
    if (!dataset) return;
    const button = fileFormat === "json" ? $("#json") : $("#markdown");
    if (button.getAttribute("aria-disabled") === "true") return;
    button.setAttribute("aria-disabled", "true");
    try {
      const text = fileFormat === "json" ? format.toJSON(dataset) : format.toMarkdown(dataset);
      const result = await api.runtime.sendMessage({ type: "SE_DOWNLOAD", text, filename: format.filename(dataset, fileFormat), mime: fileFormat === "json" ? "application/json" : "text/markdown" });
      if (result?.ok === false || result?.error) throw new Error(result.error || "The download could not be started.");
      status(`${fileFormat === "json" ? "JSON" : "Markdown"} download requested.`);
    } catch (error) {
      status("Download could not start. Your export is still available.");
      warning(error?.message || String(error));
    } finally { button.removeAttribute("aria-disabled"); }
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
  $("#markdown").addEventListener("click", () => download("md"));
  $("#json").addEventListener("click", () => download("json"));
  api?.runtime?.onMessage?.addListener((message) => {
    if (message?.type === "SE_SHOW") { show(); return Promise.resolve({ ok: true }); }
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
})();
