/* In-page controls survive closing the toolbar action and can be minimized. */
(() => {
  "use strict";
  if (globalThis.SlackExportPanel) { globalThis.SlackExportPanel.show(); return; }
  const api = globalThis.browser || globalThis.chrome;
  const host = document.createElement("div");
  host.id = "slack-thread-exporter-panel";
  const shadow = host.attachShadow({ mode: "closed" });
  shadow.innerHTML = `
    <style>
      :host { all: initial; position: fixed; top: 80px; right: 18px; z-index: 2147483646; color-scheme: light; }
      *, *::before, *::after { box-sizing: border-box; }
      .panel, .pill { font: 13px/1.5 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #172322; }
      .panel { width: 370px; max-width: calc(100vw - 32px); max-height: calc(100vh - 100px); overflow: auto; background: #fff; border: 1px solid #d9e4df; border-radius: 16px; box-shadow: 0 16px 60px #142b3340; }
      header { padding: 20px 20px 15px; border-bottom: 1px solid #e7eeea; background: #f4f8f5; border-radius: 16px 16px 0 0; }
      .topline, .row, .buttons, .presets { display: flex; align-items: center; gap: 8px; }
      .topline { justify-content: space-between; }
      h1 { font-size: 17px; line-height: 1.3; margin: 0; font-weight: 700; letter-spacing: -.3px; }
      .tag { display: block; margin-bottom: 5px; color: #3a7963; text-transform: uppercase; letter-spacing: 1.4px; font-size: 10px; font-weight: 750; }
      .source { color: #52635e; overflow-wrap: anywhere; margin-top: 7px; font-size: 12px; }
      main { padding: 18px 20px 20px; }
      p { margin: 0 0 14px; }
      .hint { font-size: 12px; line-height: 1.5; color: #5a6964; }
      label { display: block; font-weight: 650; margin: 14px 0 6px; }
      input, select, button { font: inherit; }
      input, select { width: 100%; min-height: 38px; background: #fff; color: #172322; border: 1px solid #cbd7d1; border-radius: 7px; padding: 8px 10px; }
      input[type=number] { width: 96px; }
      .count-label { flex: 1; font-size: 12px; color: #5a6964; }
      button { cursor: pointer; min-height: 36px; padding: 7px 12px; border: 1px solid #cbd7d1; border-radius: 8px; background: white; color: #253b32; font-weight: 600; }
      button:hover:enabled { background: #edf4ef; }
      button:disabled { opacity: .5; cursor: default; }
      button:focus-visible, input:focus-visible, select:focus-visible, summary:focus-visible { outline: 3px solid #73b399; outline-offset: 2px; }
      .icon { min-width: 30px; min-height: 30px; padding: 0; background: transparent; border: 0; font-size: 22px; color: #53685c; }
      .presets { margin: 8px 0 0; }
      .presets button { flex: 1; min-height: 30px; padding: 3px 12px; font-size: 12px; }
      .presets button[aria-pressed=true] { border-color: #27694f; background: #edf5f0; color: #15583f; }
      .primary { background: #155c43; border-color: #155c43; color: white; }
      .primary:hover:enabled { background: #104b36; }
      .buttons { margin-top: 18px; }
      .buttons button { flex: 1; }
      .stop { border-color: #9e6740; color: #8a4923; background: #fff9f3; }
      details { margin-top: 12px; }
      summary { cursor: pointer; color: #5a6964; font-size: 12px; }
      details label { font-size: 12px; margin-top: 10px; }
      .statusbox { padding: 12px; border-radius: 9px; background: #f4f7f5; margin-top: 16px; }
      .status { font-size: 12px; color: #354e43; overflow-wrap: anywhere; white-space: pre-line; }
      progress { display: block; width: 100%; height: 7px; margin-top: 10px; accent-color: #247a57; }
      .summary { margin: 7px 0 0; font-size: 12px; font-weight: 650; }
      .warning { margin-top: 9px; color: #8d5025; font-size: 12px; white-space: pre-line; }
      .downloads { margin-top: 10px; }
      .footnote { margin: 14px 0 0; font-size: 11px; color: #728078; }
      .pill { display: flex; align-items: center; gap: 8px; background: #155c43; border: 1px solid #d7e5dd; border-radius: 25px; color: white; padding: 10px 17px; box-shadow: 0 6px 24px #153d3338; }
      .pill:hover:enabled { background: #104b36; }
      [hidden] { display: none !important; }
      @media (max-height: 600px) { :host { top: 14px; } .panel { max-height: calc(100vh - 28px); } }
    </style>
    <section class="panel" aria-label="Slack thread exporter">
      <header><div class="topline"><div><span class="tag">Local text export</span><h1>Slack thread exporter</h1></div><button type="button" class="icon" id="minimize" aria-label="Minimize exporter" title="Minimize; collection continues">−</button></div><div class="source" id="source"></div></header>
      <main>
        <p class="hint">Choose a number of parent messages. Each selected message is collected with its thread replies.</p>
        <form id="form">
          <label for="count">Messages to collect</label>
          <div class="row"><input id="count" name="count" type="number" min="1" max="1000" step="1" value="10" required><span class="count-label">parent messages · 1–1,000</span></div>
          <div class="presets" aria-label="Message count presets"><button type="button" data-count="10" aria-pressed="true">10</button><button type="button" data-count="20" aria-pressed="false">20</button><button type="button" data-count="50" aria-pressed="false">50</button></div>
          <label for="position">Start from</label><select id="position"><option value="latest">Latest messages, then work backward</option><option value="current">Current position, then work backward</option></select>
          <label for="mode">Structure</label><select id="mode"><option value="auto">Auto-detect this channel</option><option value="questions">Questions + answers</option><option value="reviews">Tasks + review feedback</option><option value="threads">Parent messages + replies</option></select>
          <p class="hint" id="mode-note" style="margin-top:7px;margin-bottom:0"></p>
          <details><summary>Loading speed</summary><label for="delay">Wait between loading steps (milliseconds)</label><input id="delay" type="number" min="300" max="5000" step="100" value="900"><p class="hint" style="margin-top:6px;margin-bottom:0">Increase this if Slack loads slowly.</p></details>
          <div class="buttons"><button class="primary" id="start" type="submit">Collect threads</button><button class="stop" id="stop" type="button" hidden>Stop &amp; keep partial</button></div>
        </form>
        <div class="statusbox"><div id="status" class="status" role="status" aria-live="polite">Keep this Slack tab open while collecting. The exporter will scroll the channel and open threads.</div><progress id="progress" value="0" max="10" hidden aria-label="Parent messages collected"></progress><p id="summary" class="summary" hidden></p><div id="warning" class="warning" hidden></div></div>
        <div class="buttons downloads" id="downloads" hidden><button type="button" id="markdown">Download Markdown</button><button type="button" id="json">Download JSON</button></div>
        <p class="footnote">Text stays in this tab until you download it. No messages are sent. Refreshing the tab clears this export.</p>
      </main>
    </section>
    <button type="button" id="reopen" class="pill" hidden>Slack exporter</button>`;
  document.documentElement.appendChild(host);

  const $ = (selector) => shadow.querySelector(selector);
  const form = $("#form");
  let collector = null;
  let dataset = null;
  let running = false;
  let lastContext = null;

  function refreshContext() {
    try { lastContext = globalThis.SlackExportDOM.channelContext(document, location); }
    catch { lastContext = null; }
    $("#source").textContent = lastContext?.channel_name || lastContext?.channel_id || "Open a Slack channel to begin.";
    const mode = globalThis.SlackExportFormat.resolveMode(lastContext?.channel_id, $("#mode").value);
    $("#mode-note").textContent = mode === "questions" ? "First reply → structured question. Later replies → answers / discussion." : mode === "reviews" ? "Channel message → task. Replies → review feedback." : "Each channel message stays grouped with its replies.";
    if (!running) $("#start").disabled = !lastContext?.channel_id;
  }

  function show() {
    $(".panel").hidden = false;
    $("#reopen").hidden = true;
    refreshContext();
  }

  function minimize() {
    $(".panel").hidden = true;
    $("#reopen").hidden = false;
  }

  function status(message) { $("#status").textContent = message; }
  function warning(message) { $("#warning").textContent = message || ""; $("#warning").hidden = !message; }

  function setRunning(value) {
    running = value;
    form.querySelectorAll("input, select, [data-count]").forEach((element) => { element.disabled = value; });
    $("#start").hidden = value;
    $("#stop").hidden = !value;
    $("#stop").disabled = false;
    $("#stop").textContent = "Stop & keep partial";
    if (!value) refreshContext();
  }

  function onProgress(event = {}) {
    status(event.detail || event.phase || "Collecting…");
    const collected = Number(event.collected || 0);
    const requested = Number(event.requested || $("#count").value);
    $("#progress").max = Math.max(1, requested);
    $("#progress").value = Math.min(collected, requested);
    $("#progress").hidden = false;
    $("#summary").hidden = false;
    $("#summary").textContent = `${collected} / ${requested} threads · ${Number(event.replies || 0)} replies`;
    $("#reopen").textContent = `Exporting ${collected} / ${requested}`;
    if (event.warning) warning(String(event.warning));
  }

  function showResult(raw) {
    dataset = globalThis.SlackExportFormat.enrich(raw);
    const c = dataset.counts;
    $("#summary").hidden = false;
    $("#summary").textContent = `${c.captured_threads} / ${c.requested_threads ?? "?"} threads · ${c.captured_replies} replies`;
    $("#progress").value = c.captured_threads;
    $("#downloads").hidden = !c.captured_threads;
    const unverified = c.partial_threads + c.unknown_threads;
    const notes = [...(dataset.warnings || [])];
    if (unverified) notes.unshift(`${unverified} thread${unverified === 1 ? " has" : "s have"} missing or unverified replies. Details are included in the export.`);
    if (dataset.status !== "complete" && dataset.status !== "stopped" && dataset.stop_reason && !notes.length) {
      notes.push(globalThis.SlackExportFormat.runNote(dataset.stop_reason));
    }
    warning([...new Set(notes)].join("\n"));
    status(dataset.status === "complete" ? "Collection finished. Download Markdown to read or give to an LLM, or JSON for further processing." : dataset.status === "stopped" ? "Collection stopped. You can download the messages captured so far." : c.captured_threads ? "Collection finished with limitations. You can download what was captured." : "No threads were captured. Check the note below, then try again.");
    $("#reopen").textContent = `${c.captured_threads} threads ready`;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (running || !form.reportValidity()) return;
    refreshContext();
    if (!lastContext?.channel_id) { status("Open one of your Slack channels, then click the extension button again."); return; }
    const count = Number($("#count").value);
    const delayMs = Number($("#delay").value);
    if (!Number.isInteger(count) || count < 1 || count > 1000 || delayMs < 300 || delayMs > 5000) { status("Choose 1–1,000 messages and a wait of 300–5,000 milliseconds."); return; }
    dataset = null;
    $("#downloads").hidden = true;
    warning("");
    $("#progress").value = 0;
    $("#progress").max = count;
    $("#progress").hidden = false;
    $("#summary").hidden = true;
    setRunning(true);
    status("Preparing collection. Leave the Slack page open and let the exporter control scrolling.");
    try {
      collector = new globalThis.SlackExportCollector({ onProgress });
      const raw = await collector.start({ count, position: $("#position").value, mode: $("#mode").value, delayMs });
      showResult(raw);
    } catch (error) {
      const snapshot = collector?.getSnapshot?.();
      if (snapshot?.threads?.length) {
        showResult({ ...snapshot, status: "error", stop_reason: error?.message || String(error) });
      } else {
        status("Collection could not finish.");
        warning(error?.message || String(error));
        $("#reopen").textContent = "Exporter needs attention";
      }
    } finally { setRunning(false); }
  });

  $("#stop").addEventListener("click", () => {
    if (!collector || !running) return;
    $("#stop").disabled = true;
    $("#stop").textContent = "Stopping…";
    status("Stopping and retaining captured messages…");
    collector.stop();
  });

  async function download(format) {
    if (!dataset) return;
    const button = format === "json" ? $("#json") : $("#markdown");
    button.disabled = true;
    try {
      const text = format === "json" ? globalThis.SlackExportFormat.toJSON(dataset) : globalThis.SlackExportFormat.toMarkdown(dataset);
      const result = await api.runtime.sendMessage({ type: "SE_DOWNLOAD", text, filename: globalThis.SlackExportFormat.filename(dataset, format), mime: format === "json" ? "application/json" : "text/markdown" });
      if (result?.ok === false || result?.error) throw new Error(result.error || "The download could not be started.");
      status(`${format === "json" ? "JSON" : "Markdown"} download requested. Your captured data remains available here.`);
    } catch (error) { warning(`Download failed: ${error?.message || error}`); }
    finally { button.disabled = false; }
  }

  function updatePresets() { shadow.querySelectorAll("[data-count]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.count === $("#count").value))); }
  shadow.querySelectorAll("[data-count]").forEach((button) => button.addEventListener("click", () => { $("#count").value = button.dataset.count; updatePresets(); }));
  $("#count").addEventListener("input", updatePresets);
  $("#mode").addEventListener("change", refreshContext);
  $("#minimize").addEventListener("click", minimize);
  $("#reopen").addEventListener("click", show);
  $("#markdown").addEventListener("click", () => download("md"));
  $("#json").addEventListener("click", () => download("json"));
  api?.runtime?.onMessage?.addListener((message) => {
    if (message?.type === "SE_SHOW") { show(); return Promise.resolve({ ok: true }); }
    return undefined;
  });
  globalThis.SlackExportPanel = Object.freeze({ show, minimize });
  show();
})();
