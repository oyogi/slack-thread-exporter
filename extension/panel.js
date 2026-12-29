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
      :host {
        all: initial;
        position: fixed;
        inset: 0 0 auto auto;
        z-index: 2147483646;
        color-scheme: light dark;
        --paper: light-dark(#ffffff, #1a1d21);
        --ink: light-dark(#1d1c1d, #f1f1f2);
        --muted: light-dark(#5e5a60, #bdc0c4);
        --line: light-dark(#e3dfe4, #41454b);
        --edge: light-dark(#887f89, #86898d);
        --wash: light-dark(#f6f5f6, #24272b);
        --hover: light-dark(#f6f1f7, #302b33);
        --plum: light-dark(#4b174e, #39153f);
        --on-plum: #ffffff;
        --channel: #efdff0;
        --selection: light-dark(#611f69, #e6b9ee);
        --tint: light-dark(#f5edf6, #3e2b43);
        --action: light-dark(#007a5a, #007e5c);
        --action-hover: #006548;
        --on-action: #ffffff;
        --progress: light-dark(#007a5a, #47cba4);
        --attention: light-dark(#8c5200, #ffca75);
        --focus: light-dark(#1264a3, #70c2ff);
      }
      *, *::before, *::after { box-sizing: border-box; }
      .panel, .reopen {
        font: 14px/1.4 Lato, system-ui, sans-serif;
        color: var(--ink);
        background: var(--paper);
        box-shadow: 0 2px 12px #1d071f20, 0 0 0 1px #1d071f20;
      }
      .panel {
        display: flex;
        flex-direction: column;
        width: 336px;
        max-width: 100vw;
        max-height: 100dvh;
        overflow: hidden;
        border-radius: 0 0 0 12px;
      }
      header {
        flex: none;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 9px 6px 9px 14px;
        color: var(--on-plum);
        background: var(--plum);
      }
      .brand-icon { width: 36px; height: 36px; flex: none; }
      .heading { min-width: 0; flex: 1; }
      h1 { margin: 0; font-size: 17px; font-weight: 750; line-height: 1.3; letter-spacing: -.02em; }
      .source, .hint, .detail { font-size: 13px; overflow-wrap: anywhere; }
      .source, #mode-note { color: var(--channel); }
      .source {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        overflow: hidden;
        font-weight: 500;
        line-height: 1.45;
      }
      .source[data-named-channel="true"]::before { content: "#"; margin-right: 2px; font-weight: 700; }
      .hint { margin: 3px 0 0; color: var(--muted); }
      main { min-height: 0; padding: 12px 14px 14px; overflow-y: auto; overscroll-behavior: contain; }
      fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
      .field-label, legend { display: block; margin: 0; padding: 0; font-size: 14px; font-weight: 700; }
      .setting { margin-top: 4px; }
      input, button, summary { font: inherit; min-height: 44px; min-width: 44px; }
      button, .segment, summary { cursor: pointer; }
      button {
        border-radius: 7px;
        padding: 8px 12px;
        border: 1px solid var(--edge);
        color: var(--ink);
        background: var(--paper);
        font-weight: 700;
      }
      button:hover:enabled:not([aria-disabled="true"]), summary:hover, .segment:hover { background: var(--hover); }
      button:disabled, button[aria-disabled="true"] { cursor: default; }
      button[aria-busy="true"] { cursor: progress; }
      :is(button, input, summary):focus-visible, .segment:has(input:focus-visible) {
        outline: 2px solid var(--focus);
        outline-offset: 2px;
        z-index: 1;
      }
      #minimize { width: 44px; padding: 0; border: 0; background: transparent; color: inherit; font-size: 24px; font-weight: 400; }
      #minimize:hover { background: #ffffff24; }
      #minimize:focus-visible { outline-color: var(--on-plum); }
      .primary { border-color: transparent; background: var(--action); color: var(--on-action); }
      button.primary:hover:enabled:not([aria-disabled="true"]) { background: var(--action-hover); }
      button:disabled, .primary:disabled { border-color: var(--line); color: var(--muted); background: var(--wash); }
      .primary[aria-disabled="true"] { opacity: .8; }
      .count-controls { display: grid; grid-template-columns: minmax(0, 1fr) 84px; align-items: center; column-gap: 10px; }
      input[type="number"] {
        appearance: textfield;
        width: 100%;
        padding: 3px 8px;
        border: 1px solid var(--edge);
        border-radius: 7px;
        background: var(--paper);
        color: var(--ink);
        text-align: center;
        font-size: 17px;
        font-weight: 650;
        font-variant-numeric: tabular-nums;
      }
      input[type="range"] { display: block; width: 100%; margin: 0; padding: 0; accent-color: var(--selection); cursor: pointer; }
      #count-hint { display: block; margin: 1px 0 0; font-weight: 400; }
      .adjust-count {
        display: grid;
        grid-column: 1 / -1;
        grid-template-columns: 44px minmax(44px, 1fr) 44px;
        gap: 4px;
        align-items: center;
        margin-inline: -7px;
      }
      .adjust-count button {
        display: grid;
        place-items: center;
        padding: 0;
        min-width: 44px;
        border: 0;
        background: transparent;
        color: var(--selection);
        font-size: 21px;
        font-weight: 600;
        line-height: 1;
        touch-action: manipulation;
      }
      .adjust-count button[aria-disabled="true"] { color: var(--edge); }
      .adjust-count button:active:not([aria-disabled="true"]) { background: var(--tint); }
      .segments { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; margin-top: 4px; border-bottom: 1px solid var(--line); }
      .segment {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        min-height: 44px;
        padding: 5px 3px;
        border-radius: 7px 7px 0 0;
        font-weight: 550;
        text-align: center;
        color: var(--muted);
      }
      .segment input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
      .segment:has(input:checked) { background: var(--tint); color: var(--selection); font-weight: 700; }
      .segment:has(input:checked)::after {
        content: "";
        position: absolute;
        inset: auto 0 -1px;
        height: 3px;
        border-radius: 2px;
        background: currentColor;
        pointer-events: none;
      }
      #mode-segments { font-size: 13px; }
      details { margin-top: 4px; }
      summary {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 6px 4px;
        border-radius: 6px;
        font-weight: 600;
        color: var(--muted);
        list-style: none;
      }
      summary::-webkit-details-marker { display: none; }
      summary::before {
        content: "";
        width: 8px;
        height: 8px;
        margin: 0 3px 0 1px;
        border: solid currentColor;
        border-width: 0 2px 2px 0;
        transform: rotate(-45deg);
      }
      details[open] summary::before { transform: rotate(45deg); }
      .delay-label { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-top: 12px; font-weight: 650; }
      #delay-value, .summary { font-variant-numeric: tabular-nums; }
      #delay-value { color: var(--muted); font-size: 13px; }
      .delay-caption { display: flex; justify-content: space-between; padding-bottom: 6px; color: var(--muted); font-size: 12px; }
      .actions, .downloads { display: grid; margin-top: 8px; }
      #statusbox { margin-bottom: 14px; }
      .status, .warning { white-space: pre-line; overflow-wrap: anywhere; }
      .status { font-weight: 650; }
      .panel[data-state="complete"] .status { color: var(--progress); }
      .panel[data-state="partial"] .status { color: var(--attention); }
      .panel:is([data-state="complete"], [data-state="partial"]) .status {
        display: flex;
        align-items: baseline;
        gap: 8px;
      }
      .panel:is([data-state="complete"], [data-state="partial"]) .status::before {
        content: "";
        width: 14px;
        height: 14px;
        flex: none;
        align-self: flex-start;
        margin-top: 3px;
        background: currentColor;
        clip-path: path("M0 7 L2 5 L5 8 L12 1 L14 3 L5 12 Z");
      }
      .panel[data-state="partial"] .status::before {
        clip-path: path(evenodd, "M7 0 L14 14 H0 Z M6 5 V9 H8 V5 Z M6 10 V12 H8 V10 Z");
      }
      #export-source { color: var(--ink); font-weight: 650; }
      @media (min-height: 285px) {
        .panel:is([data-state="running"], [data-state="stopping"]) .export-actions {
          position: sticky;
          bottom: 0;
          background: var(--paper);
          padding-block: 4px;
          margin-block: -4px;
        }
        .export-actions .actions { margin-top: 0; }
      }
      @media (max-height: 245px) {
        .panel { display: block; overflow-y: auto; overscroll-behavior: contain; }
        main { overflow: visible; }
      }
      .summary { margin: 6px 0 0; font-size: 17px; font-weight: 700; }
      progress {
        display: block;
        width: 100%;
        height: 6px;
        margin: 9px 0 0;
        border: 0;
        border-radius: 3px;
        appearance: none;
        overflow: hidden;
        background: var(--line);
        accent-color: var(--progress);
      }
      progress::-moz-progress-bar { background: var(--progress); border-radius: 3px; }
      progress::-webkit-progress-bar { background: var(--line); }
      progress::-webkit-progress-value { background: var(--progress); border-radius: 3px; }
      .detail { margin: 7px 0 0; color: var(--muted); }
      .warning { margin-top: 8px; padding-inline-start: 8px; border-inline-start: 3px solid var(--attention); font-size: 13px; }
      #stop, #json { display: flex; align-items: center; justify-content: center; gap: 9px; }
      #stop::before, #json::before { content: ""; flex: none; background: currentColor; }
      #stop::before { width: 11px; height: 11px; border-radius: 2px; }
      #json::before {
        width: 16px;
        height: 16px;
        clip-path: path("M7 0 H9 V8 L12.5 4.5 L14 6 L8 12 L2 6 L3.5 4.5 L7 8 Z M1 14 H15 V16 H1 Z");
      }
      #save-result {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 0 6px;
        min-height: 44px;
        font-size: 13px;
        color: var(--muted);
        border-bottom: 1px solid var(--line);
      }
      #show-file {
        border: 0;
        color: var(--selection);
        text-decoration: underline;
        text-underline-offset: 3px;
        padding-inline: 4px;
      }
      #result-tools {
        margin-top: 6px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 0 8px;
      }
      #result-tools button {
        background: transparent;
        border: 0;
        padding-inline: 4px;
        font-size: 13px;
      }
      #result-tools button:hover:enabled { background: var(--hover); }
      #new-collection { color: var(--selection); display: flex; align-items: center; gap: 10px; }
      #new-collection::before {
        content: "";
        width: 8px;
        height: 8px;
        margin: 0 2px 0 0;
        border: solid currentColor;
        border-width: 0 2px 2px 0;
        transform: rotate(-45deg);
      }
      #new-collection[aria-expanded="true"]::before { transform: rotate(45deg); }
      #clear { color: var(--muted); font-weight: 500; text-decoration: underline; text-underline-offset: 3px; }
      #replace-note { margin: 0 0 10px; padding-top: 10px; border-top: 1px solid var(--line); }
      .panel:is([data-state="complete"], [data-state="partial"]) main:has(#form[hidden]) { padding-bottom: 6px; }
      .reopen { border: 0; border-radius: 0 0 0 8px; color: var(--on-plum); background: var(--plum); }
      button.reopen:hover:enabled { color: var(--ink); }
      [hidden] { display: none !important; }
      @media (forced-colors: active) {
        .panel, button.primary { border: 1px solid ButtonText; }
        .segment:has(input:checked) { color: Highlight; }
        .segment:has(input:checked)::after { background: Highlight; forced-color-adjust: none; }
        :is(button, input, summary):focus-visible, #minimize:focus-visible, .segment:has(input:focus-visible) { outline-color: Highlight; }
        progress { appearance: auto; }
        #stop::before, #json::before, .panel[data-state] .status::before { display: none; }
      }
    </style>
    <section class="panel" aria-labelledby="title" data-state="idle">
      <header>
        <img id="brand-icon" class="brand-icon" alt="" hidden>
        <div class="heading">
          <h1 id="title" data-i18n="appTitle">Export threads</h1>
          <div class="source" id="source"></div>
          <p class="hint" id="mode-note" hidden></p>
        </div>
        <button type="button" id="minimize" aria-label="Minimize Slack export" data-i18n-aria-label="minimizeExport" title="Minimize" data-i18n-title="minimize">−</button>
      </header>
      <main>
        <div id="statusbox" hidden><div id="status" class="status" role="status" aria-live="polite" aria-atomic="true"></div><p id="summary" class="summary" hidden></p><progress id="progress" value="0" max="10" hidden aria-label="Threads processed" data-i18n-aria-label="messagesCollected"></progress><p id="detail" class="detail" hidden></p><p id="export-source" class="hint" hidden></p><div id="warning" class="warning" role="alert" hidden></div></div>
        <div class="export-actions">
          <div class="actions" id="run-actions" hidden><button id="stop" type="button" data-i18n="stopKeepPartial">Stop and keep results</button></div>
          <div class="downloads" id="downloads" aria-label="Download JSON" data-i18n-aria-label="downloadExport" hidden><button type="button" class="primary" id="json" data-i18n="downloadExport">Download JSON</button></div>
        </div>
        <div id="save-result" hidden>
          <span id="save-caption" role="status"></span>
          <button type="button" id="show-file" data-i18n="showInFolder" hidden>Show in folder</button>
        </div>
        <div id="result-tools" hidden>
          <button type="button" id="new-collection" aria-controls="form" aria-expanded="false" data-i18n="newCollection">New collection</button>
          <button id="clear" type="button" data-i18n="clearSavedExport">Clear saved copy</button>
        </div>
        <form id="form">
          <p id="replace-note" class="hint" data-i18n="replaceSavedNote" hidden>The first saved message replaces the previous copy in this panel. Downloads are kept.</p>
          <fieldset id="settings">
            <div class="count-controls">
              <div>
                <label id="count-label" class="field-label" for="count" data-i18n="messagesLabel">Parent messages</label>
                <span id="count-hint" class="hint" data-i18n="replyLimitHint">Replies are counted separately.</span>
              </div>
              <input id="count" name="count" aria-describedby="count-hint" type="number" inputmode="numeric" min="1" max="1000" step="1" value="10" required>
              <div class="adjust-count">
                <button type="button" id="decrease" aria-label="Decrease by one message" data-i18n-aria-label="subtractMessage" aria-controls="count">−</button>
                <input id="count-range" type="range" min="1" max="1000" step="1" value="10" aria-labelledby="count-label" aria-describedby="count-hint">
                <button type="button" id="increase" aria-label="Increase by one message" data-i18n-aria-label="addMessage" aria-controls="count">+</button>
              </div>
            </div>
            <fieldset id="position" class="setting"><legend data-i18n="startFrom">Start from</legend><div class="segments" id="position-segments"><label class="segment" for="position-latest"><input type="radio" id="position-latest" name="position" value="latest" checked><span data-i18n="positionLatest">Latest</span></label><label class="segment" for="position-current"><input type="radio" id="position-current" name="position" value="current"><span data-i18n="positionCurrent">Current position</span></label></div></fieldset>
            <details id="loading-options">
              <summary data-i18n="collectionOptions">Collection options</summary>
              <fieldset id="mode-field" class="setting"><legend data-i18n="structureLabel">Structure</legend><div class="segments" id="mode-segments"><label class="segment" for="mode-threads"><input type="radio" id="mode-threads" name="mode" value="threads" checked><span data-i18n="structureThreads">Threads</span></label><label class="segment" for="mode-questions"><input type="radio" id="mode-questions" name="mode" value="questions"><span data-i18n="structureQuestions">Questions</span></label><label class="segment" for="mode-reviews"><input type="radio" id="mode-reviews" name="mode" value="reviews"><span data-i18n="structureReviews">Reviews</span></label></div></fieldset>
              <div class="delay-label"><label for="delay" data-i18n="loadingDelay">Loading delay</label><span id="delay-value" aria-hidden="true">500 ms</span></div>
              <input id="delay" type="range" min="300" max="5000" step="100" value="500" data-i18n-aria-label="waitPerStep" aria-label="Wait per step (ms)">
              <div class="delay-caption" aria-hidden="true"><span>300 ms</span><span>5000 ms</span></div>
            </details>
          </fieldset>
          <div class="actions"><button class="primary" id="start" type="submit" data-i18n="collect">Collect</button></div>
        </form>
      </main>
    </section>
    <button type="button" id="reopen" class="reopen" data-i18n="appTitle" hidden>Export threads</button>`;
  i18n?.localize(shadow);
  host.lang = i18n?.language || "en";
  const nodes = new Map();
  const $ = selector => { if (!nodes.has(selector)) nodes.set(selector, shadow.querySelector(selector)); return nodes.get(selector); };
  const panel = $(".panel");
  const form = $("#form");
  if (api?.runtime?.getURL) { $("#brand-icon").src = api.runtime.getURL("icons/icon.svg"); $("#brand-icon").hidden = false; }
  let context = null;
  let contextReady = false;
  let channelMode = "threads";
  let layoutKey = null;
  let layoutRevision = 0;
  let layoutLoading = false;
  let layoutWrites = Promise.resolve();
  let job = null;
  let editingJob = null;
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
  let downloadReceipt = null;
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
  function clearRunWarnings() {
    // A new run or Clear cannot fix a failed activation, layout or preference write.
    for (const key of ["begin", "clear", "data", "download", "load", "partial", "route", "save", "stop"]) warnings.delete(key);
  }
  function running() { return Boolean(run); }
  function active() { return running() || jobs.active(job); }
  function currentView() { return run ? { id: run.id, source: run.source, options: run.options, state: run.stopping ? "stopping" : "running", progress: lastProgress } : job; }
  function radio(name) { return shadow.querySelector(`input[name="${name}"]:checked`)?.value; }
  function selectRadio(name, value) {
    const node = shadow.querySelector(`input[name="${name}"][value="${value}"]`);
    if (node) node.checked = true;
  }
  function applyLayout(mode) {
    channelMode = format.resolveMode(mode);
    selectRadio("mode", channelMode);
  }

  // Read a layout on a channel change. An older read cannot undo a later
  // navigation or a choice made while Firefox was reading local storage.
  async function loadLayout(source, refresh = false) {
    const key = source?.workspace_id && source.channel_id
      ? `slackExportLayout:${source.workspace_id}:${source.channel_id}` : null;
    if (key === layoutKey && !refresh) return;
    if (key !== layoutKey) applyLayout("threads");
    layoutKey = key;
    const revision = ++layoutRevision;
    warning("layout", "");
    layoutLoading = Boolean(key && api?.storage?.local);
    if (!layoutLoading) return;
    try {
      await layoutWrites;
      const stored = await api.storage.local.get(key);
      if (revision === layoutRevision) applyLayout(stored[key]);
    } catch (error) {
      if (revision === layoutRevision) warning("layout", t("preferencesLoadFailed", "Saved settings are unavailable; the defaults are ready to use. $1", [error.message]));
    } finally {
      if (revision === layoutRevision) { layoutLoading = false; render(); }
    }
  }

  function rememberLayout(mode) {
    if (!layoutKey || (mode === channelMode && !layoutLoading)) return;
    const key = layoutKey;
    const revision = ++layoutRevision;
    layoutLoading = false;
    applyLayout(mode);
    warning("layout", "");
    render();
    layoutWrites = layoutWrites.then(() => mode === "threads"
      ? api.storage.local.remove(key) : api.storage.local.set({ [key]: mode })
    ).catch(error => {
      if (revision !== layoutRevision) return;
      warning("layout", t("preferencesSaveFailed", "Your settings could not be saved. You can still collect messages. $1", [error.message]));
      render();
    });
  }
  function syncCount() {
    const count = Number($("#count").value);
    if (Number.isInteger(count) && count >= 1 && count <= 1000) $("#count-range").value = String(count);
    const value = Number($("#count-range").value);
    $("#decrease").setAttribute("aria-disabled", String(value <= 1));
    $("#increase").setAttribute("aria-disabled", String(value >= 1000));
  }
  function nudgeCount(step) {
    if (active() || clearing || form.hidden) return;
    const field = $("#count");
    const value = Math.min(1000, Math.max(1, Number($("#count-range").value) + step));
    if (field.value === String(value)) return;
    field.value = String(value);
    settingChanged({ target: field });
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
    if (!next || job?.id !== next.id) {
      editingJob = null;
      downloadReceipt = null;
      warning("download", "");
    }
    job = next;
    const raw = next?.dataset;
    const fingerprint = next?.id && next.updatedAt ? JSON.stringify([next.id, next.updatedAt, next.state, storageVersion, next.error, raw?.status, raw?.stop_reason, raw?.threads?.length, raw?.warnings?.length, next.progress?.collected, next.progress?.processed, next.progress?.replies]) : null;
    if (fingerprint !== null && fingerprint === jobFingerprint) return;
    jobFingerprint = fingerprint;
    counts = null;
    dataWarning = "";
    if (!next || !jobs.active(next)) remoteStopId = null;
    if (next?.dataset) {
      try {
        counts = format.counts(next.dataset);
        const notes = [...(next.dataset.warnings || [])];
        if (next.restored) notes.unshift(t("keptPreviousResult", "No messages were saved in the new collection. Your previous export is still available."));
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
    panel.dataset.state = isActive ? stopping ? "stopping" : "running" : job ? hasData ? partial ? "partial" : "complete" : "empty" : warnings.size ? "error" : "idle";
    $("#settings").disabled = isActive || clearing;
    // Keep the last download in reach. Opening the form never starts a new run.
    const editing = hasData && editingJob !== null && editingJob === job?.id;
    $("#result-tools").hidden = !job || isActive;
    $("#new-collection").hidden = !hasData || isActive;
    $("#new-collection").disabled = clearing;
    $("#new-collection").setAttribute("aria-expanded", String(editing));
    $("#replace-note").hidden = !editing;
    $("#form").hidden = isActive || (hasData && !editing);
    if (editing) $("#start").setAttribute("aria-describedby", "replace-note");
    else $("#start").removeAttribute("aria-describedby");
    $("#start").disabled = !context?.channel_id || !contextReady || layoutLoading || clearing;
    $("#mode-field").disabled = !context?.channel_id;
    $("#mode-note").hidden = channelMode === "threads";
    text("#mode-note", channelMode === "questions" ? t("modeQuestions", "Questions + answers") : channelMode === "reviews" ? t("modeReviews", "Tasks + review feedback") : "");
    $("#source").dataset.namedChannel = String(Boolean(contextReady && context?.channel_name && !context.channel_name.startsWith("#") && !context.channel_id.startsWith("D")));
    text("#source", (contextReady ? context?.channel_name : context?.channel_id) || context?.channel_id || t("openSlackChannel", "Open a Slack channel."));
    if ($("#source").title !== $("#source").textContent) $("#source").title = $("#source").textContent;
    text("#start", hasData ? t("collectAgain", "Collect again") : t("collect", "Collect"));
    $("#start").classList.toggle("primary", !hasData);
    $("#run-actions").hidden = !isActive;
    buttonState("#stop", stopping, stopping ? t("stopping", "Stopping…") : t("stopKeepPartial", "Stop and keep results"));
    $("#downloads").hidden = !hasData;
    buttonState("#json", downloading, downloading ? t("requestingDownload", "Preparing download…") : partial ? t("downloadPartialExport", "Download partial JSON") : t("downloadExport", "Download JSON"));
    const saved = downloadReceipt?.jobId === view?.id && downloadReceipt?.state === "complete";
    const pending = downloadReceipt?.jobId === view?.id && downloadReceipt?.state === "in_progress";
    $("#save-result").hidden = !hasData || (!saved && !pending);
    $("#show-file").hidden = !saved || !downloadReceipt?.canShow;
    text("#save-caption", pending ? t("downloadPending", "Waiting for Firefox to finish the download…")
      : !saved ? "" : downloadReceipt.partial ? t("partialJsonSaved", "Partial JSON saved") : t("jsonSaved", "JSON saved"));
    $("#clear").hidden = !job || isActive;
    buttonState("#clear", clearing, clearing ? t("clearingSavedExport", "Clearing saved export…") : t("clearSavedExport", "Clear saved copy"));
    $("#summary").hidden = !view;
    const totals = [captured, requested || "?", replies];
    if (requested === 1) {
      text("#summary", replies === 1 ? t("singleThreadOneReply", "$1 / $2 thread · $3 reply", totals) : t("singleThreadReplies", "$1 / $2 thread · $3 replies", totals));
    } else {
      text("#summary", replies === 1 ? t("threadSummaryOneReply", "$1 / $2 threads · $3 reply", totals) : t("threadSummary", "$1 / $2 threads · $3 replies", totals));
    }
    const processed = isActive && Number.isInteger(view?.progress?.processed) ? view.progress.processed : captured;
    $("#progress").hidden = !isActive || !requested || view?.progress?.phase === "done";
    $("#progress").max = Math.max(1, requested);
    $("#progress").value = Math.max(0, Math.min(processed, requested));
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
    else if (job?.dataset?.status === "stopped") status = t("stoppedReady", "Stopped. Partial export ready.");
    else if (hasData) status = partial ? t("partialReady", "Partial export ready.") : recovered ? t("recoveredReady", "Recovered export. Ready to download.") : t("panelReady", "Ready to download.");
    else if (context?.channel_id && !contextReady) status = t("channelLoading", "Waiting for Slack to load this channel…");
    if (!isActive && saved && !partial && !downloadReceipt.partial && !clearing) status = t("collectionFinished", "Collection complete.");
    if (!isActive && downloading) status = t("requestingDownload", "Preparing download…");
    else if (actionMessage) status = actionMessage;
    text("#status", status);
    const messages = [...new Set([run ? "" : dataWarning, run ? "" : job?.error, ...warnings.values()].filter(Boolean))].join("\n");
    text("#warning", messages);
    $("#warning").hidden = !messages;
    $("#statusbox").hidden = !status && !messages && !view;
    let reopenLabel = t("appTitle", "Export threads");
    if (isActive) reopenLabel = t("exportCount", "Export: $1 / $2", [captured, requested || "?"]);
    else if (hasData && partial) reopenLabel = t("partialThreadsReady", "Partial export · $1 of $2", [captured, requested || "?"]);
    else if (hasData) reopenLabel = captured === 1 ? t("oneThreadReady", "1 thread ready") : t("threadsReady", "$1 threads ready", [captured]);
    text("#reopen", reopenLabel);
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

  // Slack can use a different appearance from Firefox. Match the message
  // surface when it has a solid background and let Firefox decide otherwise.
  function panelColorScheme() {
    const pane = document.querySelector('[data-qa="message_pane"], .p-message_pane');
    for (let node = pane; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      const rgb = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(style.backgroundColor);
      if (rgb) {
        const brightness = 0.2126 * rgb[1] + 0.7152 * rgb[2] + 0.0722 * rgb[3];
        return brightness < 128 ? "dark" : "light";
      }
      if (style.colorScheme === "dark" || style.colorScheme === "light") return style.colorScheme;
    }
    return "light dark";
  }

  function refreshContext() {
    const scheme = panelColorScheme();
    if (host.style.colorScheme !== scheme) host.style.colorScheme = scheme;
    let current = null;
    try { current = globalThis.SlackExportDOM.channelContext(document, location); } catch (_) { /* A temporarily missing Slack view is reported on collection. */ }
    context = current;
    contextReady = Boolean(current?.channel_id && globalThis.SlackExportDOM.channelReady(document, location));
    void loadLayout(current);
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

  function optionsFromForm() { return { count: Number($("#count").value), position: radio("position"), mode: channelMode, delayMs: Number($("#delay").value) }; }
  function safePreferences(value = {}) {
    return {
      count: Number.isInteger(value.count) && value.count >= 1 && value.count <= 1000 ? value.count : 10,
      position: ["latest", "current"].includes(value.position) ? value.position : "latest",
      delayMs: Number.isInteger(value.delayMs) && value.delayMs >= 300 && value.delayMs <= 5000 && value.delayMs % 100 === 0 ? value.delayMs : 500,
      minimized: value.minimized === true,
    };
  }
  let preferencesReady;
  function savePreferences(patch = {}) {
    const validated = safePreferences(patch);
    for (const key of ["count", "position", "delayMs", "minimized"]) {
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
        if (warnings.delete("preferences")) render();
      }).catch(error => { warning("preferences", t("preferencesSaveFailed", "Your settings could not be saved. You can still collect messages. $1", [error.message])); render(); });
    }, 150);
  }
  preferencesReady = (async () => {
    try {
      const stored = api?.storage?.local?.get ? (await api.storage.local.get(preferenceKey))[preferenceKey] : null;
      const preferences = safePreferences(stored || {});
      if (!preferencesTouched) { $("#count").value = String(preferences.count); syncCount(); selectRadio("position", preferences.position); $("#delay").value = String(preferences.delayMs); updateDelay(); }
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
    if (form.hidden || active() || clearing || !form.reportValidity()) return;
    refreshContext();
    if (!context?.channel_id) { actionMessage = t("openChannelToCollect", "Open a Slack channel to collect messages."); render(); return; }
    if (!contextReady) { actionMessage = t("channelLoading", "Waiting for Slack to load this channel…"); render(); return; }
    if (layoutLoading) return;
    const options = optionsFromForm();
    if (!Number.isInteger(options.count) || options.count < 1 || options.count > 1000 || !["latest", "current"].includes(options.position) || !Number.isInteger(options.delayMs) || options.delayMs < 300 || options.delayMs > 5000 || options.delayMs % 100 !== 0) {
      actionMessage = t("invalidOptions", "Choose 1–1,000 messages and a wait of 300–5,000 ms."); render(); return;
    }
    watcher.pause();
    savePreferences();
    warning("begin", "");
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
      const begin = await request({ type: "SE_RUN_BEGIN", source, options, expectedId: job?.id || null, pageId: globalThis.__SlackExportPageId });
      if (typeof begin.runId !== "string" || !begin.runId) throw new Error(t("missingCollectionId", "The extension did not assign a collection ID."));
      run.id = begin.runId;
      ownedRunId = run.id;
      saveBlocked = false;
      clearRunWarnings();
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
        let recoveredJob;
        try {
          const receipt = await request({ type: "SE_RUN_END", runId: completedRun.id, dataset: outcome, progress: lastProgress, ...(runError ? { error: runError } : {}) });
          recoveredJob = receipt.recoveredJob;
          warning("save", "");
          finalSaved = true;
        }
        catch (error) { saveBlocked = true; warning("save", t("exportSaveFailed", "Could not save this export on this device. Download it here before closing this Slack tab. $1", [error.message])); }
        if (recoveredJob) {
          ownedRunId = null;
          updateJob(recoveredJob, true);
        } else updateJob({ id: completedRun.id, source, options, state: outcome?.stop_reason === "source_tab_reloaded" ? "interrupted" : "finished", dataset: outcome, progress: lastProgress, error: outcome ? null : runError });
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
  function receiveDownload(receipt, state, canShow) {
    if (!downloadReceipt || downloadReceipt.receipt !== receipt || downloadReceipt.jobId !== currentView()?.id) return;
    if (!["in_progress", "complete", "interrupted"].includes(state)) return;
    // An onChanged event can beat the response to the original download request.
    if (downloadReceipt.state === "interrupted" || (downloadReceipt.state === "complete" && state !== "complete")) return;
    downloadReceipt.state = state;
    downloadReceipt.canShow ||= Boolean(canShow && state === "complete");
    if (state === "interrupted") warning("download", t("downloadInterrupted", "Download interrupted. Your export is available to try again."));
    render();
  }
  async function showFile(event) {
    if (!event.isTrusted || !downloadReceipt?.canShow || downloadReceipt.jobId !== currentView()?.id) return;
    const selected = downloadReceipt;
    try {
      await request({ type: "SE_SHOW_DOWNLOAD", receipt: selected.receipt });
    } catch (_) {
      if (downloadReceipt !== selected) return;
      selected.canShow = false;
      warning("download", t("background_folder_unavailable", "Open Downloads in Firefox to locate this file."));
      render();
    }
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
    const receipt = crypto.randomUUID();
    downloadReceipt = null;
    downloading = true;
    actionMessage = "";
    warning("download", "");
    render();
    try {
      await new Promise(resolve => setTimeout(resolve, 0));
      const raw = selectedCollector ? selectedCollector.getSnapshot() : savedDataset;
      const selected = jobs.snapshot(raw, selectedState);
      if (currentView()?.id === selectedId) {
        downloadReceipt = { jobId: selectedId, receipt, state: "requested", partial: selected.status !== "complete", canShow: false };
      }
      const result = await request({ type: "SE_DOWNLOAD", receipt, text: format.toJSON(selected), filename: format.filename(selected), mime: "application/json" });
      if (result.state) receiveDownload(receipt, result.state, result.canShow);
      else if (!active() && currentView()?.id === selectedId && downloadReceipt?.state === "requested") actionMessage = t("downloadRequested", "Download requested.");
    } catch (error) {
      if (currentView()?.id === selectedId) {
        downloadReceipt = null;
        warning("download", t("downloadFailed", "Download failed. $1", [error.message]));
      }
    }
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
      if (job?.id === id) { updateJob(null); collector = null; ownedRunId = null; saveBlocked = false; clearRunWarnings(); actionMessage = t("savedExportCleared", "Saved export cleared."); }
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
        clearRunWarnings();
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
  // Slack redirects printable keys from the shadow host to its message composer.
  // Keep native editing and focus navigation inside the controls intact.
  for (const type of ["keydown", "keypress", "keyup"]) {
    shadow.addEventListener(type, event => {
      event.stopPropagation();
      if (type === "keydown" && event.key === "Escape" && !event.defaultPrevented && !panel.hidden && panel.contains(event.target)) {
        event.preventDefault();
        minimize();
      }
    });
  }
  function settingChanged(event) {
    preferencesTouched = true;
    const input = event.target;
    if (input.name === "mode") { rememberLayout(input.value); return; }
    updateDelay();
    if (input.id === "count-range") $("#count").value = input.value;
    if (input.id === "count" || input.id === "count-range") syncCount();
    const field = ["count", "count-range"].includes(input.id) ? "count" : input.id === "delay" ? "delayMs" : input.name === "position" ? "position" : null;
    if (field) savePreferences({ [field]: ["count", "delayMs"].includes(field) ? Number(input.value) : input.value });
  }
  $("#decrease").addEventListener("click", () => nudgeCount(-1));
  $("#increase").addEventListener("click", () => nudgeCount(1));
  $("#settings").addEventListener("input", settingChanged);
  $("#settings").addEventListener("change", settingChanged);
  $("#minimize").addEventListener("click", minimize);
  $("#reopen").addEventListener("click", () => show({ focus: true }));
  $("#stop").addEventListener("click", stop);
  $("#json").addEventListener("click", download);
  $("#show-file").addEventListener("click", showFile);
  $("#new-collection").addEventListener("click", () => {
    if (!job || active() || clearing) return;
    editingJob = editingJob === job.id ? null : job.id;
    render();
    if (editingJob) focus($("#count"));
  });
  $("#clear").addEventListener("click", clear);
  api?.runtime?.onMessage?.addListener(message => {
    if (message?.type === "SE_DOWNLOAD_STATE") {
      receiveDownload(message.receipt, message.state, message.canShow);
      return Promise.resolve({ ok: true });
    }
    if (message?.type === "SE_SHOW") { if (message.focus !== false) warning("activation", message.activationWarning || ""); show({ focus: message.focus !== false }); return Promise.resolve({ ok: true }); }
    if (message?.type === "SE_CONTEXT_CHANGED") { contextChanged(); return Promise.resolve({ ok: true }); }
    if (["SE_RUN_STATUS", "SE_STOP_RUN"].includes(message?.type)) {
      if (!ownedRunId || message.runId !== ownedRunId) return Promise.resolve({ ok: false, error: t("wrongRunTab", "This collection does not belong to this Slack tab.") });
      if (message.type === "SE_STOP_RUN") { stopRun(); return Promise.resolve({ ok: true }); }
      return Promise.resolve({ ok: true, runId: ownedRunId, running: Boolean(run?.id === ownedRunId) });
    }
    return undefined;
  });
  api?.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local") return;
    if (Object.hasOwn(changes, "slackExportJob")) { storageVersion++; watcher.invalidate(); }
    if (layoutKey && Object.hasOwn(changes, layoutKey)) void loadLayout(context, true);
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) contextChanged(); void watcher.visibilityChanged(); });
  window.addEventListener("popstate", contextChanged);
  window.addEventListener("hashchange", contextChanged);
  function startContextTimer() {
    clearInterval(contextTimer);
    contextTimer = setInterval(() => {
      // Reopening always refreshes context. A minimized idle panel need not scan Slack rows.
      if (!panel.hidden || run) contextChanged();
    }, 1000);
  }
  window.addEventListener("pagehide", () => { stopRun("source_tab_reloaded"); clearInterval(contextTimer); watcher.pause(); rootObserver.disconnect(); observedRoot = null; });
  window.addEventListener("pageshow", () => { contextChanged(); startContextTimer(); if (!run && !saveBlocked) void watcher.resume(); });
  globalThis.SlackExportPanel = Object.freeze({ show, minimize, refresh: contextChanged, reattach });
  syncCount();
  updateDelay();
  reattach();
  startContextTimer();
  show({ focus: !autoload });
})();
