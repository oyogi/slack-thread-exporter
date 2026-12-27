/* Collects the rendered Slack UI. No Slack API calls, tokens, or hidden state. */
(() => {
  "use strict";
  const t = (key, fallback, values = []) => globalThis.SlackExportI18n?.t(key, fallback, values) ?? fallback.replace(/\$(\d+)/g, (_, n) => String(values[Number(n) - 1] ?? ""));
  if (globalThis.SlackExportCollector) return;

  const D = globalThis.SlackExportDOM;
  if (!D) throw new Error(t("collector_parser_missing", "Slack DOM parser is missing."));
  const key = (ts) => {
    const [seconds = "", fraction = ""] = String(ts || "").split(".");
    return seconds.padStart(16, "0") + fraction.padEnd(6, "0");
  };
  const compare = (a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
  const validCount = (n) => Number.isSafeInteger(n) && n >= 0;
  const unique = (items) => [...new Set(items)];
  const reasonError = (name, message) => Object.assign(new Error(message), { name });
  const latestMessage = (prior, current) => {
    // A complete observation can legitimately be shorter after an edit. Keep
    // the previous full text only when the new observation is a known preview.
    if (prior && !prior.truncated && current.truncated) return prior;
    return {
      ...prior, ...current,
      author: current.author || prior?.author || null,
      author_id: current.author_id || prior?.author_id || null,
      author_inferred: current.author ? current.author_inferred : prior?.author_inferred || false
    };
  };

  class SlackExportCollector {
    constructor({ onProgress = () => {} } = {}) {
      this.onProgress = onProgress;
      this.running = false;
      this.result = null;
      this.activeRecord = null;
    }

    stop(reason = "user_stopped") {
      if (!this.running || this.stopped) return;
      this.stopReason = ["channel_changed", "source_tab_reloaded"].includes(reason) ? reason : "user_stopped";
      this.stopped = true;
      this.abortController.abort();
    }

    getSnapshot() {
      return this.result ? JSON.parse(JSON.stringify(this.result)) : null;
    }

    check() {
      if (this.stopped) {
        if (this.stopReason === "channel_changed") throw reasonError("ChannelChanged", t("collector_channel_changed", "Slack changed channels or workspaces. The export stopped to keep conversations separate."));
        if (this.stopReason === "source_tab_reloaded") throw reasonError("SourceUnloaded", t("collector_source_reloaded", "The Slack page was reloaded or left. Collection stopped; captured messages were kept."));
        throw reasonError("ExportStopped", t("collector_stopped", "Stopped by you; collected messages were kept."));
      }
      const current = D.channelContext(document, location);
      if (this.result && (current.channel_id !== this.result.source.channel_id || current.workspace_id !== this.result.source.workspace_id)) {
        throw reasonError("ChannelChanged", t("collector_channel_changed", "Slack changed channels or workspaces. The export stopped to keep conversations separate."));
      }
    }

    async pause(ms = this.options.delayMs) {
      this.check();
      const signal = this.abortController.signal;
      await new Promise((resolve) => {
        const done = () => { clearTimeout(timer); signal.removeEventListener("abort", done); resolve(); };
        const timer = setTimeout(done, ms);
        signal.addEventListener("abort", done, { once: true });
      });
      this.check();
    }

    report(phase, detail, extra = {}) {
      const state = {
        phase, detail,
        // A captured parent is immediately downloadable, even while its replies are loading.
        collected: this.result ? this.result.threads.length : 0,
        processed: Math.max(0, (this.result?.threads.length || 0) - (this.activeRecord ? 1 : 0)),
        requested: this.options ? this.options.count : 0,
        replies: this.result ? this.result.threads.reduce((sum, item) => sum + item.replies.length, 0) : 0,
        ...extra
      };
      try { this.onProgress(state); } catch (_) { /* UI callbacks cannot corrupt collection. */ }
    }

    channelList() {
      this.check();
      const list = D.findChannelList(document);
      if (!list) throw new Error(t("collector_list_missing", "The channel message list is not visible. Open the channel's Messages view, close search results, and try again."));
      return list;
    }

    channelMessages() {
      const result = [];
      let previousAuthor = null;
      for (const row of D.messageRows(this.channelList())) {
        const message = D.parseMessage(row, { ...this.result.source, previousAuthor });
        if (!message) { previousAuthor = null; continue; }
        if ((message.channel_id && message.channel_id !== this.result.source.channel_id) ||
            (message.thread_ts && message.thread_ts !== message.ts)) {
          previousAuthor = null;
          continue;
        }
        previousAuthor = message;
        result.push({ row, message });
      }
      return result.sort((a, b) => compare(a.message.ts, b.message.ts));
    }

    async waitForChannelMessages() {
      if (!D.hasLoadingMessages) return;
      const deadline = Date.now() + Math.max(12000, this.options.delayMs * 10);
      while (D.hasLoadingMessages(this.channelList())) {
        this.report("loading", t("collector_messages_loading", "Waiting for channel messages to finish loading…"));
        if (Date.now() >= deadline) {
          throw new Error(t("collector_messages_loading_timeout", "Some channel messages are still loading. Collection stopped without skipping them; captured messages were kept. Wait for Slack to finish loading and try again."));
        }
        await this.pause(Math.min(this.options.delayMs, 350));
      }
    }

    async expandText(scope) {
      if (!scope || !D.getExpandButtons) return;
      // Only parser-recognized text expanders; never task action buttons or links.
      for (let round = 0; round < 3; round++) {
        const buttons = D.getExpandButtons(scope).filter((button) => button.isConnected && !button.disabled);
        if (!buttons.length) return;
        for (const button of buttons) { this.check(); button.click(); }
        await this.pause();
      }
    }

    async closeThread() {
      const panel = D.findThreadPanel(document);
      const close = panel && panel.querySelector('[data-qa="close_flexpane"], [data-qa="close_thread"], [data-qa="thread_close"]');
      if (close) { close.click(); await this.pause(Math.min(350, this.options.delayMs)); }
    }

    async seekLatest() {
      this.report("positioning", t("collector_seeking_latest", "Moving to the latest messages…"));
      const pane = this.channelList().closest('[data-qa="message_pane"], .p-message_pane') || this.channelList();
      const jump = pane.querySelector('[data-qa="jump_to_bottom"], [data-qa="jump_to_latest"], [data-qa="new_messages_bar"], .p-message_pane__jump_to_bottom');
      if (jump && jump.matches('button, [role="button"]')) { jump.click(); await this.pause(); }
      let lastSignature = "";
      let stable = 0;
      for (let step = 0; step < 90; step++) {
        this.check();
        const list = this.channelList();
        const scroll = D.findScrollContainer(list);
        if (!scroll) throw new Error(t("collector_scrollbar_missing", "Cannot find Slack's message scrollbar. Try Current position or reload Slack."));
        scroll.scrollTop = scroll.scrollHeight;
        await this.pause();
        await this.waitForChannelMessages();
        const rows = this.channelMessages();
        const currentScroll = D.findScrollContainer(this.channelList());
        if (!currentScroll) throw new Error(t("collector_scrollbar_lost", "The channel scrollbar disappeared."));
        const atBottom = currentScroll.scrollHeight - currentScroll.clientHeight - currentScroll.scrollTop <= 4;
        const signature = rows.map((item) => item.message.ts).join(",") + ":" + currentScroll.scrollHeight;
        stable = atBottom && signature === lastSignature ? stable + 1 : 0;
        lastSignature = signature;
        // A settled empty channel should reach the no-messages hint without 90 retries.
        if (stable >= 3 && (rows.length || step >= 6)) return;
      }
      throw new Error(t("collector_latest_not_settled", "Slack did not settle at the latest messages. Jump to the desired messages in Slack and use Current position."));
    }

    currentAnchor() {
      const rows = this.channelMessages();
      const scroll = D.findScrollContainer(this.channelList());
      const viewport = scroll && scroll.getBoundingClientRect();
      const visible = rows.filter(({ row }) => {
        const rect = row.getBoundingClientRect();
        return !viewport || !viewport.height || (rect.bottom > viewport.top && rect.top < viewport.bottom);
      });
      const selected = this.options.position === "current" && visible.length ? visible : rows;
      return selected.length ? selected[selected.length - 1].message.ts : null;
    }

    async waitForThread(parent) {
      const deadline = Date.now() + Math.max(12000, this.options.delayMs * 10);
      let verified = false;
      while (Date.now() < deadline) {
        this.check();
        const panel = D.findThreadPanel(document);
        if (panel) {
          const root = D.getThreadParent(panel);
          if (root && root.ts === parent.ts && (!root.channel_id || root.channel_id === this.result.source.channel_id)) {
            if (verified) return panel;
            verified = true;
          } else {
            verified = false;
            // Thread roots can be virtualized offscreen. Make the root visible before reading replies.
            const scroll = D.findScrollContainer(panel);
            if (scroll) scroll.scrollTop = 0;
          }
        }
        await this.pause(Math.min(this.options.delayMs, 350));
      }
      throw new Error(t("collector_thread_timeout", "The thread did not show the matching parent message in time. No replies from another thread were used. Try a larger loading delay."));
    }

    captureThread(panel, record, messages) {
      const root = D.getThreadParent(panel);
      if (root && (root.ts !== record.parent.ts || (root.channel_id && root.channel_id !== this.result.source.channel_id))) {
        throw new Error(t("collector_thread_changed", "The open thread changed while collecting. Collection of this thread stopped."));
      }
      if (D.threadReplyCount) {
        const n = D.threadReplyCount(panel);
        if (validCount(n)) record.expected_replies = validCount(record.expected_replies) ? Math.max(n, record.expected_replies) : n;
      }
      let previousAuthor = null;
      try {
        for (const row of D.messageRows(panel)) {
          const message = D.parseMessage(row, { ...this.result.source, previousAuthor });
          if (!message) { previousAuthor = null; continue; }
          if (message.channel_id && message.channel_id !== this.result.source.channel_id) {
            throw new Error(t("collector_wrong_channel", "A message from a different channel appeared in the thread."));
          }
          if (message.thread_ts && message.thread_ts !== record.parent.ts) {
            throw new Error(t("collector_wrong_thread", "Slack displayed a reply belonging to a different thread."));
          }
          if (message.ts === record.parent.ts) {
            record.parent = { ...latestMessage(record.parent, message), reply_count: record.parent.reply_count };
            previousAuthor = record.parent;
            continue;
          }
          if (!root && message.thread_ts !== record.parent.ts) {
            previousAuthor = null;
            // When virtualization removes the root, a reply's own permalink must
            // still prove membership. An unrelated open panel is never evidence.
            record.warnings.push(t("collector_unverified_reply", "A reply without verifiable thread membership was skipped while the parent was offscreen."));
            continue;
          }
          previousAuthor = message;
          messages.set(message.ts, latestMessage(messages.get(message.ts), message));
        }
      } finally {
        // An invalid later row must not discard the verified replies already
        // captured in this pass when the caller retains a partial export.
        record.replies = [...messages.values()].sort((a, b) => compare(a.ts, b.ts));
      }
    }

    async readThread(record, row) {
      const replyButton = D.getReplyButton(row);
      if (!replyButton) {
        if (record.expected_replies === 0) record.completeness = "complete";
        else {
          record.completeness = validCount(record.expected_replies) ? "partial" : "unknown";
          record.warnings.push(t("collector_reply_button_missing", "No reply button was available. No thread replies could be verified."));
        }
        return;
      }
      const existing = D.findThreadPanel(document);
      const existingRoot = existing && D.getThreadParent(existing);
      if (!existingRoot || existingRoot.ts !== record.parent.ts) {
        await this.closeThread();
        const current = this.channelMessages().find((item) => item.message.ts === record.parent.ts);
        const button = current && D.getReplyButton(current.row);
        if (!button) throw new Error(t("collector_parent_moved", "The parent moved out of the loaded message list before its thread could open."));
        button.click();
      }
      await this.waitForThread(record.parent);
      const messages = new Map();
      let lastSignature = "";
      let stagnant = 0;
      let enough = 0;
      let loadingSince = null;
      const deadline = Date.now() + Math.max(120000, this.options.delayMs * 150);

      // Start at the root, then move down in overlapping increments so virtual rows are not skipped.
      const firstPanel = D.findThreadPanel(document);
      const firstScroll = firstPanel && D.findScrollContainer(firstPanel);
      if (firstScroll) { firstScroll.scrollTop = 0; await this.pause(); }

      for (let step = 0; step < 600 && Date.now() < deadline; step++) {
        this.check();
        let panel = D.findThreadPanel(document);
        if (!panel) throw new Error(t("collector_thread_closed", "The thread panel closed before all replies were collected."));
        await this.expandText(panel);
        panel = D.findThreadPanel(document);
        if (!panel) throw new Error(t("collector_thread_disappeared", "The thread panel disappeared."));
        this.captureThread(panel, record, messages);
        const replyProgress = String(record.replies.length) + (validCount(record.expected_replies) ? "/" + record.expected_replies : "");
        this.report("replies", t("collector_reading_replies", "Reading replies for message $1 of $2 ($3)…", [this.result.threads.length, this.options.count, replyProgress]));

        if (D.hasLoadingMessages?.(panel)) {
          // A matching reply count can precede Slack filling the visible text.
          enough = 0;
          loadingSince ??= Date.now();
          if (Date.now() - loadingSince >= 12000) {
            record.completeness = "partial";
            record.warnings.push(t("collector_thread_loading_timeout", "Some replies were still loading. Only the replies already available were saved."));
            return;
          }
          await this.pause();
          continue;
        }
        loadingSince = null;
        if (validCount(record.expected_replies) && record.replies.length >= record.expected_replies) {
          // A second settled observation catches delayed content and reply-count updates.
          enough++;
          if (enough >= 2) { record.completeness = "complete"; return; }
          await this.pause();
          continue;
        }
        enough = 0;
        const scroll = D.findScrollContainer(panel);
        if (!scroll) break;
        const signature = record.replies.map((item) => item.ts).join(",") + ":" + scroll.scrollHeight + ":" + Math.round(scroll.scrollTop);
        const atBottom = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 4;
        stagnant = atBottom && signature === lastSignature ? stagnant + 1 : 0;
        lastSignature = signature;
        if (stagnant >= 4) break;
        if (scroll.clientHeight <= 0) throw new Error(t("collector_thread_area_hidden", "The thread is hidden or has no visible scrolling area. Keep the channel visible and retry."));
        scroll.scrollTop = Math.min(scroll.scrollHeight, scroll.scrollTop + Math.max(1, scroll.clientHeight * 0.65));
        await this.pause();
      }
      record.completeness = validCount(record.expected_replies) ? "partial" : "unknown";
      record.warnings.push(validCount(record.expected_replies)
        ? t("collector_replies_missing", "Slack showed $1 replies, but $2 were collected before loading stopped or timed out.", [record.expected_replies, record.replies.length])
        : t("collector_unknown_reply_count", "Slack did not expose a reliable reply count. The replies that loaded were saved; completeness is unknown."));
    }

    validateRecord(record) {
      if ([record.parent, ...record.replies].some((message) => message.truncated)) {
        record.completeness = "partial";
        record.warnings.push(t("collector_collapsed_text", "At least one message still has collapsed text. Its visible text was saved."));
      }
      if (record.replies.length && record.expected_replies === null && record.completeness !== "partial") record.completeness = "unknown";
      record.warnings = unique(record.warnings);
    }

    async start(options = {}) {
      if (this.running) throw new Error(t("collector_already_running", "An export is already running."));
      const count = Number(options.count ?? 20);
      if (!Number.isSafeInteger(count) || count < 1 || count > 1000) throw new Error(t("collector_invalid_count", "Choose a whole number from 1 to 1000."));
      this.options = {
        count,
        position: options.position === "current" ? "current" : "latest",
        mode: ["auto", "questions", "reviews", "threads"].includes(options.mode) ? options.mode : "auto",
        delayMs: Math.min(5000, Math.max(300, Number(options.delayMs) || 500))
      };
      this.result = {
        schema_version: "1.0", exported_at: new Date().toISOString(),
        source: D.channelContext(document, location),
        selection: { requested_count: count, position: this.options.position, mode: this.options.mode },
        status: "partial", stop_reason: "in_progress", threads: [], warnings: []
      };
      this.running = true;
      this.stopped = false;
      this.stopReason = null;
      this.abortController = new AbortController();
      const seen = new Set();
      try {
        if (!this.result.source.channel_id || !/^https:\/\/app\.slack\.com\/client\//.test(location.href)) {
          throw new Error(t("collector_open_channel", "Open a Slack channel at app.slack.com before starting."));
        }
        this.channelList();
        if (this.options.position === "latest") await this.seekLatest();
        await this.waitForChannelMessages();
        const anchor = this.currentAnchor();
        if (!anchor) throw new Error(t("collector_no_messages", "No messages are loaded. Wait for Slack to load the channel and try again."));
        this.result.selection.anchor_ts = anchor;
        let stagnant = 0;
        let lastSignature = "";
        let scrollSteps = 0;
        while (this.result.threads.length < count) {
          this.check();
          await this.waitForChannelMessages();
          const candidates = this.channelMessages().filter(({ message }) => compare(message.ts, anchor) <= 0 && !seen.has(message.ts));
          if (candidates.length) {
            stagnant = 0;
            const candidate = candidates[candidates.length - 1];
            await this.expandText(candidate.row);
            const refreshed = this.channelMessages().find((item) => item.message.ts === candidate.message.ts) || candidate;
            const parent = refreshed.message;
            seen.add(parent.ts);
            const record = { parent, replies: [], expected_replies: validCount(parent.reply_count) ? parent.reply_count : null, completeness: "partial", warnings: [] };
            this.result.threads.push(record);
            this.activeRecord = record;
            this.report("opening", t("collector_opening_message", "Opening message $1 of $2…", [this.result.threads.length, count]));
            try {
              await this.readThread(record, refreshed.row);
            } catch (error) {
              if (["ExportStopped", "ChannelChanged", "SourceUnloaded"].includes(error.name)) throw error;
              record.completeness = "partial";
              record.warnings.push(String(error.message || error));
              this.report("warning", t("collector_thread_incomplete", "A thread could not be fully collected; its available text was kept."), { warning: String(error.message || error) });
            }
            this.validateRecord(record);
            this.activeRecord = null;
            await this.closeThread();
            continue;
          }
          this.report("scrolling", t("collector_loading_older", "Loading older messages ($1/$2)…", [this.result.threads.length, count]));
          const scroll = D.findScrollContainer(this.channelList());
          if (!scroll) throw new Error(t("collector_scrollbar_unavailable", "The channel scrollbar is unavailable; collected messages were kept."));
          const signature = this.channelMessages().map((item) => item.message.ts).join(",") + ":" + scroll.scrollHeight + ":" + Math.round(scroll.scrollTop);
          stagnant = signature === lastSignature ? stagnant + 1 : 0;
          lastSignature = signature;
          if (stagnant >= 5 || scrollSteps++ > Math.max(150, count * 20)) {
            this.result.stop_reason = "no_more_loaded_messages";
            this.result.warnings.push(t("collector_history_limit", "Requested $1 parent messages, collected $2. Slack did not load more older messages. This may be the start of available history or a loading limit.", [count, this.result.threads.length]));
            break;
          }
          if (scroll.clientHeight <= 0) throw new Error(t("collector_channel_area_hidden", "The channel is hidden or has no visible scrolling area. Keep the channel visible and retry."));
          scroll.scrollTop = Math.max(0, scroll.scrollTop - Math.max(1, scroll.clientHeight * 0.65));
          await this.pause();
        }
        if (this.result.threads.length === count) {
          const complete = this.result.threads.every((record) => record.completeness === "complete");
          this.result.status = complete ? "complete" : "partial";
          this.result.stop_reason = complete ? "requested_count_collected" : "some_threads_incomplete";
        }
      } catch (error) {
        if (this.activeRecord) {
          this.activeRecord.completeness = "partial";
          this.activeRecord.warnings.push(String(error.message || error));
          this.validateRecord(this.activeRecord);
        }
        this.result.status = error.name === "ExportStopped" ? "stopped" : this.result.threads.length ? "partial" : "error";
        this.result.stop_reason = error.name === "ExportStopped" ? "user_stopped" : error.name === "ChannelChanged" ? "channel_changed" : error.name === "SourceUnloaded" ? "source_tab_reloaded" : "collection_error";
        this.result.warnings.push(String(error.message || error));
      } finally {
        this.running = false;
        this.activeRecord = null;
        this.result.exported_at = new Date().toISOString();
        this.result.threads.sort((a, b) => compare(a.parent.ts, b.parent.ts));
        this.result.warnings = unique(this.result.warnings);
        this.report("done", this.result.status === "complete" ? t("collector_complete", "Collection complete. Your JSON export is ready.") : t("collector_finished_with_notes", "Collection finished with notes. Available text is ready to download."));
      }
      return this.getSnapshot();
    }
  }

  globalThis.SlackExportCollector = SlackExportCollector;
})();
