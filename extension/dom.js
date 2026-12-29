/* Slack's rendered messages only. No session storage, cookies, or network APIs. */
(() => {
  "use strict";

  const channelRoute = /^https:\/\/app\.slack\.com\/client\/([A-Z0-9]+)\/([CDG][A-Z0-9]+)(?:[/?#]|$)/;
  const SELECTORS = Object.freeze({
    message: '[data-qa="message_container"]',
    channelList: '.p-message_pane .c-message_list',
    thread: '[data-qa="threads_flexpane"], .p-threads_flexpane',
    threadParent: '.c-message_kit__thread_message--root, [data-qa="thread_parent_message"]',
    replyButton: '[data-qa="reply_bar_count"], button.c-message__reply_count',
    closeThread: '[data-qa="close_flexpane"]',
    threadCount: '.p-threads_flexpane__separator_count',
    scroll: '.c-scrollbar__hider, [data-qa="slack_kit_scrollbar"]',
    expand: '[data-qa="message_expand"], [data-qa="message_text_see_more"], [data-qa="expand_message"], .c-message__more',
    body: '[data-qa="message-text"], .c-message_kit__blocks, [data-qa="attachment-blocks-renderer"], [data-qa="message_attachment_v2"], .c-message_attachment_v2, .c-message_attachment, [data-qa="file_attachment"], .c-file',
    attachments: '[data-qa="message_attachment_v2"], .c-message_attachment_v2, .c-message_attachment, [data-qa="file_attachment"], .c-file',
  });

  function selectAll(root, selector) {
    if (!root?.querySelectorAll) return [];
    const result = [...root.querySelectorAll(selector)];
    if (root.matches?.(selector)) result.unshift(root);
    return result;
  }

  function outermost(nodes) {
    const set = new Set(nodes);
    return nodes.filter(node => {
      for (let p = node.parentElement; p; p = p.parentElement) if (set.has(p)) return false;
      return true;
    });
  }

  function clean(value) {
    return String(value ?? "").replace(/\u00a0/g, " ").trim();
  }

  function hidden(node) {
    return !!node?.closest?.('[hidden], [aria-hidden="true"], [data-slack-exporter-root]');
  }

  function visibleFirst(nodes) {
    const candidates = nodes.filter(node => !hidden(node));
    return candidates.find(node => node.getClientRects?.().length) || candidates[0] || null;
  }

  function absoluteURL(value, doc) {
    if (!value || value === "#") return null;
    try {
      const base = doc?.location?.href || doc?.baseURI;
      const url = new URL(value, base && /^https?:/.test(base) ? base : "https://app.slack.com/");
      return /^(https?:|mailto:)$/.test(url.protocol) ? url.href : null;
    } catch { return null; }
  }

  function canonicalTS(value) {
    const text = String(value || "");
    return /^\d{9,12}\.\d{1,6}$/.test(text) ? text : null;
  }

  function messageStamp(row) {
    // A link quoted in the message or an attachment belongs to the text.
    const outsideBody = node => !node.closest(SELECTORS.body);
    return selectAll(row, 'a.c-timestamp[href]').find(outsideBody) ||
      selectAll(row, 'a[href*="/archives/"][href*="/p"]').find(outsideBody);
  }

  // A recycled row can update its channel attribute before its timestamp link.
  // Accept either on its own, but never combine conflicting channel identities.
  function rowChannel(row, stamp = messageStamp(row)) {
    const explicit = row.getAttribute("data-msg-channel-id");
    const href = stamp?.getAttribute("href") || "";
    const archive = /^(?:https:\/\/(?:[a-z0-9-]+\.)*slack\.com)?\/archives\/([CDG][A-Z0-9]+)\/p\d+(?:[/?#]|$)/i;
    const linked = archive.exec(href)?.[1]?.toUpperCase();
    return { id: explicit || linked || null, conflict: Boolean(explicit && linked && explicit !== linked) };
  }

  function timestampFor(row) {
    if (!row) return null;
    for (const value of [
      row.getAttribute?.("data-msg-ts"), row.getAttribute?.("data-ts"),
      row.getAttribute?.("data-item-key"),
      row.querySelector?.('[data-msg-ts]')?.getAttribute("data-msg-ts"),
      row.querySelector?.('a.c-timestamp[data-ts]')?.getAttribute("data-ts"),
      row.querySelector?.('[data-message-ts]')?.getAttribute("data-message-ts"),
      row.closest?.('[data-item-key]')?.getAttribute("data-item-key"),
    ]) {
      const ts = canonicalTS(value);
      if (ts) return ts;
    }
    const href = messageStamp(row)?.getAttribute("href") || "";
    const digits = href.match(/\/p(\d{15,18})(?:[?#]|$)/)?.[1];
    return digits ? `${digits.slice(0, -6)}.${digits.slice(-6)}` : null;
  }

  function findChannelList(doc = document) {
    for (const selector of [
      SELECTORS.channelList,
      '.p-message_pane [data-qa="slack_kit_list"]',
      '[data-qa="message_pane"] .c-message_list',
      '[data-qa="message_pane"] [data-qa="slack_kit_list"]',
      '.c-message_list',
    ]) {
      const root = visibleFirst(selectAll(doc, selector).filter(node =>
        !node.closest(SELECTORS.thread) && !node.closest('[data-qa="search_results"], .p-search_results')));
      if (root) return root;
    }
    return null;
  }

  function findThreadPanel(doc = document) {
    return visibleFirst(selectAll(doc, '[data-qa="threads_flexpane"]')) ||
      visibleFirst(selectAll(doc, '.p-threads_flexpane'));
  }

  function messageRows(root) {
    if (!root) return [];
    let nodes = selectAll(root, SELECTORS.message);
    if (!nodes.length) nodes = selectAll(root, '[data-msg-ts], [data-qa="virtual-list-item"][data-item-key]');
    return outermost(nodes).filter(row =>
      row.getAttribute("data-qa-placeholder") !== "true" && timestampFor(row));
  }

  function hasLoadingMessages(root) {
    return selectAll(root, '[data-qa-placeholder="true"]').some(node => !hidden(node));
  }

  function findScrollContainer(root) {
    if (!root) return null;
    if (root.matches?.(SELECTORS.scroll)) return root;
    const enclosing = root.closest?.(SELECTORS.scroll);
    if (enclosing) return enclosing;
    const known = selectAll(root, SELECTORS.scroll).filter(node => !hidden(node));
    const containingMessages = known.filter(node => node.querySelector(SELECTORS.message));
    if (containingMessages.length) return visibleFirst(containingMessages);
    if (known.length) return visibleFirst(known);
    const win = root.ownerDocument?.defaultView;
    const candidates = [root, ...selectAll(root, '[style*="overflow"], [class*="scroll"]')];
    for (const node of candidates) {
      const overflow = win?.getComputedStyle?.(node)?.overflowY;
      if (/auto|scroll/.test(overflow || "") && node.scrollHeight > node.clientHeight) return node;
    }
    return null;
  }

  function channelContext(doc = document, locationLike = doc.location) {
    const url = String(locationLike?.href || locationLike || "");
    const match = channelRoute.exec(url);
    if (!match) return { workspace_id: null, channel_id: null, channel_name: null, url };
    const channelId = match[2];
    let nameNode = visibleFirst(selectAll(doc, '[data-qa="channel_name"]'));
    if (!nameNode) nameNode = visibleFirst(selectAll(doc, '[data-qa="channel_name_button"]'));
    if (!nameNode && channelId) {
      const sidebar = selectAll(doc, '[data-qa="channel-sidebar-channel"]')
        .find(node => node.getAttribute("data-channel-id") === channelId || node.getAttribute("href")?.split(/[?#]/)[0].split("/").includes(channelId));
      nameNode = sidebar?.querySelector('.p-channel_sidebar__name') || sidebar;
    }
    // The source identifies the conversation. Do not copy incidental tab state
    // such as an open thread, a query or a fragment into checkpoints and JSON.
    const channelURL = `https://app.slack.com/client/${match[1]}/${channelId}`;
    return { workspace_id: match[1], channel_id: channelId, channel_name: clean(nameNode?.textContent) || null, url: channelURL };
  }

  // A URL change can precede React replacing the old channel's message list.
  // In that gap, reading the old list would silently export the wrong channel.
  function channelReady(doc = document, locationLike = doc.location) {
    const route = channelRoute.exec(String(locationLike?.href || locationLike || ""));
    if (!route) return false;
    const expected = route[2];
    const selected = doc.querySelector('[data-qa="channel-sidebar"]')?.getAttribute('data-qa-channel-sidebar-selected-item-id');
    if (selected && /^[CDG][A-Z0-9]+$/i.test(selected) && selected !== expected) return false;
    const list = findChannelList(doc);
    if (!list || hasLoadingMessages(list)) return false;
    return messageRows(list).every(row => {
      const { id, conflict } = rowChannel(row);
      return !conflict && (!id || id === expected);
    });
  }

  function textFromNode(root) {
    if (!root) return "";
    const preserved = [];
    const stash = value => {
      const index = preserved.push(value) - 1;
      return `\uE100${index}\uE101`;
    };
    function codeText(node) {
      if (node.nodeType === 3) return node.nodeValue || "";
      if (node.nodeType !== 1 || node.matches('script, style, [hidden], [data-stringify-ignore="true"]')) return "";
      if (node.tagName === "BR") return "\n";
      return [...node.childNodes].map(codeText).join("");
    }
    function render(node, depth = 0) {
      if (node.nodeType === 3) {
        const value = (node.nodeValue || "").replace(/\u00a0/g, " ").replace(/\r\n?/g, "\n");
        if (!value.trim() && value.includes("\n")) return "";
        return value.replace(/[\t ]+/g, " ");
      }
      if (node.nodeType !== 1) return "";
      const tag = node.tagName;
      const kind = node.getAttribute("data-stringify-type");
      // Slack marks real <br>s aria-hidden for screen readers; they are still text breaks.
      if (tag === "BR" || kind === "line-break") return "\n";
      if (kind === "paragraph-break") return "\n\n";
      if (node.hasAttribute("hidden") || node.getAttribute("data-stringify-ignore") === "true" ||
          node.hasAttribute("data-copy-exclude") || node.matches('script, style, svg, button, input, textarea, select, [contenteditable="true"], [role="toolbar"]')) return "";
      if (tag === "IMG") {
        const emoji = node.getAttribute("data-stringify-emoji");
        if (emoji) return emoji;
        const alt = node.getAttribute("alt") || "";
        return alt && node.closest('[data-qa="emoji"], .c-emoji') ? alt : (alt ? `[image: ${alt}]` : "");
      }
      if (node.getAttribute("aria-hidden") === "true") return "";
      if (kind === "emoji" && node.getAttribute("data-stringify-emoji")) return node.getAttribute("data-stringify-emoji");
      if (kind === "mention" || kind === "channel" || node.matches('.c-member_slug, .c-channel_slug')) {
        return node.getAttribute("data-stringify-label") || node.getAttribute("data-member-label") || clean(node.textContent);
      }
      if (tag === "PRE" || kind === "pre" || node.matches('.p-rich_text_preformatted')) {
        const text = codeText(node).replace(/\r\n?/g, "\n");
        const runs = text.match(/`+/g) || [];
        const fence = "`".repeat(Math.max(3, ...runs.map(run => run.length + 1)));
        return `\n\n${stash(`${fence}\n${text.replace(/^\n|\n$/g, "")}\n${fence}`)}\n\n`;
      }
      if (tag === "CODE" || kind === "code" || node.matches('.c-mrkdwn__code')) {
        const text = codeText(node);
        const runs = text.match(/`+/g) || [];
        const fence = "`".repeat(Math.max(1, ...runs.map(run => run.length + 1)));
        const padding = /^`|`$/.test(text) ? " " : "";
        return stash(`${fence}${padding}${text}${padding}${fence}`);
      }
      if (tag === "UL" || tag === "OL") {
        let number = Number.parseInt(node.getAttribute("start") || "1", 10) || 1;
        return "\n" + [...node.children].map(child => {
          if (child.tagName !== "LI") return render(child, depth);
          const explicitValue = child.getAttribute("value");
          if (explicitValue && /^\d+$/.test(explicitValue)) number = Number.parseInt(explicitValue, 10);
          const marker = tag === "OL" ? `${number++}. ` : "- ";
          const body = [...child.childNodes].map(item => render(item, depth + 1)).join("").trim();
          return `${"  ".repeat(depth)}${marker}${body}\n`;
        }).join("") + "\n";
      }
      let contents = [...node.childNodes].map(child => render(child, depth)).join("");
      if (tag === "A") {
        if (node.matches('.c-timestamp')) return "";
        const url = absoluteURL(node.getAttribute("href"), node.ownerDocument);
        const label = clean(contents);
        return url && label && label !== url ? `${label} (${url})` : label || url || "";
      }
      if (tag === "BLOCKQUOTE" || kind === "quote") {
        contents = contents.trim();
        return contents ? "\n\n" + contents.split("\n").map(line => `> ${line}`).join("\n") + "\n\n" : "";
      }
      if (tag === "HR") return "\n\n---\n\n";
      if (tag === "TD" || tag === "TH") return `${contents} | `;
      if (tag === "TR") return `\n${contents.replace(/ \| $/, "")}\n`;
      if (/^(P|H[1-6]|SECTION|ARTICLE|TABLE)$/.test(tag)) return `\n\n${contents}\n\n`;
      if (/^(DIV|LI)$/.test(tag)) return `\n${contents}\n`;
      return contents;
    }
    return render(root)
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .replace(/\uE100(\d+)\uE101/g, (_, index) => preserved[Number(index)] || "");
  }

  function getReplyButton(row) {
    return row?.querySelector?.(SELECTORS.replyButton) ||
      row?.querySelector?.('[data-qa="reply_bar"] button') || null;
  }

  function parseCount(value) {
    // Locale grouping characters are stripped; decimals and abbreviated counts remain unknown.
    if (/\d\s*(?:[kmb]|mil|milhão|milhões|thousand|million|billion)\b/i.test(String(value || ""))) return null;
    const match = String(value || "").match(/(?:^|\s)([0-9][0-9.,\s\u00a0\u202f]*)(?=\s*[A-Za-zÀ-ž]|$)/);
    if (!match) return null;
    const raw = match[1].trim();
    if (/[.,]\d{1,2}$/.test(raw)) return null;
    const count = Number(raw.replace(/[.,\s\u00a0\u202f]/g, ""));
    return Number.isSafeInteger(count) && count >= 0 ? count : null;
  }

  function getExpandButtons(row) {
    if (!row) return [];
    return selectAll(row, SELECTORS.expand).filter(node =>
      !hidden(node) && node.getAttribute("aria-expanded") !== "true");
  }

  function directAuthor(row) {
    const sender = row.querySelector('[data-qa="message_sender_name"], [data-message-sender], .c-message__sender_button');
    const wrapper = row.querySelector('[data-qa="message_sender"], .c-message__sender');
    const author = clean(wrapper?.getAttribute("data-stringify-text") || sender?.textContent) || null;
    let authorId = sender?.getAttribute("data-user-id") || sender?.getAttribute("data-member-id") ||
      wrapper?.getAttribute("data-user-id") || row.getAttribute("data-user-id") || null;
    const senderId = sender?.getAttribute("data-message-sender");
    if (!authorId && /^[UWB][A-Z0-9]+$/.test(senderId || "")) authorId = senderId;
    if (!authorId) {
      const profile = row.querySelector('.c-message_kit__avatar[href], .c-message__sender a[href]')?.getAttribute("href");
      authorId = profile?.match(/\/(?:team|services)\/([UWB][A-Z0-9]+)/)?.[1] || null;
    }
    return { author, author_id: authorId };
  }

  function parseMessage(row, context = {}) {
    if (!row) return null;
    if (!row.matches?.(SELECTORS.message) && row.querySelector?.(SELECTORS.message)) row = row.querySelector(SELECTORS.message);
    if (row.getAttribute("data-qa-placeholder") === "true") return null;
    const ts = timestampFor(row);
    if (!ts) return null;
    const stamp = messageStamp(row);
    const channel = rowChannel(row, stamp);
    if (channel.conflict) {
      const fallback = "A message link points to a different channel. Wait for Slack to load and try again.";
      throw new Error(globalThis.SlackExportI18n?.t("collector_channel_conflict", fallback) || fallback);
    }
    const channelId = channel.id || context.channel_id || null;
    let permalink = absoluteURL(stamp?.getAttribute("href"), row.ownerDocument);
    // Build a link only when there is enough observed context to make one.
    if (!permalink && context.workspace_id && channelId) {
      permalink = `https://app.slack.com/client/${context.workspace_id}/${channelId}/thread/${channelId}-${ts}`;
    }
    let threadTs = null;
    if (permalink) {
      try { threadTs = canonicalTS(new URL(permalink).searchParams.get("thread_ts")); } catch { /* leave unknown */ }
    }
    const explicit = directAuthor(row);
    const previous = context.previousAuthor;
    let inferred = false;
    const compact = !row.querySelector('[data-qa="message_sender"], [data-qa="message_sender_name"], .c-message__sender, .c-message_kit__avatar');
    const sameKnownAuthor = explicit.author_id && previous?.author_id && explicit.author_id === previous.author_id;
    const unnamedCompactAuthor = !explicit.author_id && compact;
    if (!explicit.author && previous && typeof previous === "object" && previous.author &&
        (sameKnownAuthor || unnamedCompactAuthor)) {
      explicit.author = previous.author;
      explicit.author_id ||= previous.author_id || null;
      inferred = true;
    }
    const parts = outermost(selectAll(row, SELECTORS.body));
    const texts = parts.map(textFromNode).filter(Boolean);
    const text = texts.join("\n\n");
    const attachments = outermost(selectAll(row, SELECTORS.attachments)).map(node => {
      const titleNode = node.querySelector('.c-message_attachment__title, .c-file__title, [data-qa="file_name"], [data-qa="file_title"]');
      const anchor = titleNode?.closest('a[href]') || titleNode?.querySelector('a[href]') || node.querySelector('a[href]');
      return { title: clean(titleNode?.textContent) || null, text: textFromNode(node), url: absoluteURL(anchor?.getAttribute("href"), row.ownerDocument) };
    }).filter(item => item.title || item.text || item.url);
    const replyButton = getReplyButton(row);
    const countNode = replyButton || row.querySelector('[data-qa="reply_bar_count"]');
    const countAttr = row.getAttribute("data-reply-count");
    const replyCount = countAttr != null && /^\d+$/.test(countAttr) ? Number(countAttr) : parseCount(countNode?.textContent);
    const truncated = getExpandButtons(row).length > 0;
    // Channel notices such as joins have real timestamps but no conversation.
    // Returning null also breaks compact-author inference across the notice.
    if (!text && !replyButton && !replyCount && !truncated && row.querySelector(".c-message__system_message") &&
        !row.querySelector(SELECTORS.attachments) && !row.closest(SELECTORS.thread)) return null;
    const edited = !!row.querySelector('[data-qa="message_edited"], .c-message__edited_label, .c-message_kit__edited');
    return {
      id: ts, ts, channel_id: channelId, author: explicit.author, author_id: explicit.author_id,
      author_inferred: inferred, text, permalink, thread_ts: threadTs,
      reply_count: replyCount, attachments, edited, truncated,
    };
  }

  function getThreadParent(panel, context = {}) {
    if (!panel) return null;
    const explicit = panel.querySelector(SELECTORS.threadParent);
    if (explicit) return parseMessage(explicit, context);
    const rows = messageRows(panel);
    const referenced = new Set();
    for (const row of rows) {
      const href = messageStamp(row)?.getAttribute("href");
      if (!href) continue;
      try {
        const ts = canonicalTS(new URL(href, "https://app.slack.com/").searchParams.get("thread_ts"));
        if (ts) referenced.add(ts);
      } catch { /* malformed or relative URLs are not identity evidence */ }
    }
    if (referenced.size !== 1) return null;
    const ts = [...referenced][0];
    const parent = rows.find(row => timestampFor(row) === ts);
    return parent ? parseMessage(parent, context) : null;
  }

  function threadReplyCount(panel) {
    if (!panel) return null;
    return parseCount(panel.querySelector(SELECTORS.threadCount)?.textContent);
  }

  globalThis.SlackExportDOM = Object.freeze({
    SELECTORS, channelContext, channelReady, findChannelList, findThreadPanel, messageRows, hasLoadingMessages,
    parseMessage, getReplyButton, getThreadParent, findScrollContainer, textFromNode,
    timestampFor, canonicalTS, parseCount, getExpandButtons, threadReplyCount,
  });
})();
