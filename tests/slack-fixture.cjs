'use strict';

// An intentionally small Slack-like DOM. This contains invented messages only.
// Windowed rendering removes off-screen rows, exercising the exporter's handling
// of Slack's virtual lists instead of testing only a static HTML page.
function installSlackFixture(options = {}) {
  const channelId = options.channelId || 'CDEMOQUESTIONS';
  const workspaceId = options.workspaceId || 'TEXAMPLE';
  const channelCount = options.channelCount ?? 8;
  const replyCount = options.replyCount ?? 2;
  const channelRowHeight = 142;
  const threadRowHeight = 132;
  const baseSeconds = 1796000000;
  const messages = Array.from({ length: channelCount }, (_, index) => {
    const seconds = baseSeconds + index * 100;
    return {
      index,
      ts: `${seconds}.100000`,
      author: `Question author ${index}`,
      text: `Question summary ${index}`,
      replies: Array.from({ length: options.replyCounts?.[index] ?? replyCount }, (_, replyIndex) => ({
        ts: `${seconds + replyIndex + 1}.${String(200001 + replyIndex).padStart(6, '0')}`,
        author: replyIndex === 0 ? 'Question workflow' : `Answer author ${replyIndex}`,
        text: replyIndex === 0 ? `Structured question ${index}: how should this behave?` : `Answer ${replyIndex} to question ${index}.`,
      })),
    };
  });

  const style = document.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; }
    body { margin: 0; font: 14px/1.4 sans-serif; }
    .p-message_pane { width: 600px; padding: 12px; }
    .c-message_list { position: relative; }
    .c-scrollbar__hider { height: 360px; width: 100%; overflow-y: auto; overflow-x: hidden; }
    .c-virtual_list__scroll_container { position: relative; width: 100%; }
    .c-virtual_list__item { position: absolute; width: 100%; padding: 8px; border-bottom: 1px solid #ddd; }
    [data-qa="threads_flexpane"] { position: absolute; top: 0; left: 620px; width: 420px; padding: 10px; }
    .p-flexpane_header { height: 42px; }
    .p-threads_flexpane__separator_count { margin: 8px 0; }
    [data-qa="message_sender_name"] { font-weight: bold; }
    [data-qa="message-text"] { margin: 8px 0; }
    button { cursor: pointer; }
    .c-timestamp { margin-left: 8px; }
  `;
  document.head.append(style);
  document.body.innerHTML = '<div data-qa="channel_name">fixture-questions</div><div class="p-message_pane" data-qa="message_pane"><div class="c-message_list"><div class="c-virtual_list c-scrollbar"><div class="c-scrollbar__hider" data-qa="slack_kit_scrollbar"><div class="c-virtual_list__scroll_container" data-qa="slack_kit_list" role="list"></div></div></div></div></div>';
  const channelScroller = document.querySelector('.p-message_pane .c-scrollbar__hider');
  const channelList = channelScroller.firstElementChild;
  channelList.style.height = `${Math.max(channelCount * channelRowHeight, 360)}px`;

  const state = window.fixture = {
    messages,
    channelScroller,
    threadScroller: null,
    channelScrollEvents: 0,
    threadScrollEvents: 0,
    opened: [],
    currentThread: null,
    renderChannel,
    openThread,
    setChannel(newChannelId) {
      history.pushState({}, '', `/client/${workspaceId}/${newChannelId}`);
      document.querySelector('[data-qa="channel_name"]').textContent = 'different-channel';
      document.querySelectorAll('.p-message_pane [data-msg-channel-id]').forEach(node => node.setAttribute('data-msg-channel-id', newChannelId));
    },
  };

  function element(name, attributes = {}, text = null) {
    const node = document.createElement(name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    if (text !== null) node.textContent = text;
    return node;
  }

  function row(message, index, height, root = false, parent = null) {
    const wrapper = element('div', {
      class: 'c-virtual_list__item',
      role: 'listitem',
      'data-qa': 'virtual-list-item',
      'data-item-key': message.ts,
      style: `top: ${index * height}px; min-height: ${height}px;`,
    });
    const container = element('div', {
      class: `c-message_kit__message ${root ? 'c-message_kit__thread_message--root' : ''}`,
      'data-qa': 'message_container',
      'data-msg-ts': message.ts,
      'data-msg-channel-id': channelId,
    });
    const content = element('div', { 'data-qa': 'message_content' });
    const sender = element('span', {
      'data-qa': 'message_sender',
      'data-stringify-type': 'replace',
      'data-stringify-text': message.author,
    });
    sender.append(element('button', {
      'data-qa': 'message_sender_name',
      'data-message-sender': '',
      'data-member-id': `U${message.author.replace(/\W/g, '').toUpperCase()}`,
      type: 'button',
    }, message.author));
    content.append(sender);
    const url = `https://fixture-workspace.slack.com/archives/${channelId}/p${message.ts.replace('.', '')}` + (parent ? `?thread_ts=${parent.ts}&cid=${channelId}` : '');
    content.append(element('a', { class: 'c-timestamp', 'data-ts': message.ts, href: url }, '12:00'));
    const body = element('div', { 'data-qa': 'message-text', class: 'c-message__message_blocks' });
    body.append(element('div', { class: 'p-rich_text_section' }, message.text));
    content.append(body);
    if (!parent && !root) {
      const bar = element('div', { class: 'c-message__reply_bar', 'data-qa': 'reply_bar' });
      const advertisedCount = options.advertisedReplies ?? message.replies.length;
      const button = element('button', { 'data-qa': 'reply_bar_count', type: 'button' }, `${advertisedCount} ${advertisedCount === 1 ? 'resposta' : 'respostas'}`);
      button.addEventListener('click', () => {
        state.opened.push(message.index);
        if (options.stuckThreads?.includes(message.index)) return;
        if (options.openDelayMs) setTimeout(() => openThread(message), options.openDelayMs);
        else openThread(message);
      });
      bar.append(button);
      content.append(bar);
    }
    container.append(content);
    wrapper.append(container);
    return wrapper;
  }

  function renderChannel() {
    const start = options.staticChannel ? 0 : Math.max(0, Math.floor(channelScroller.scrollTop / channelRowHeight) - 1);
    const end = options.staticChannel ? messages.length : Math.min(messages.length, Math.ceil((channelScroller.scrollTop + channelScroller.clientHeight) / channelRowHeight) + 1);
    channelList.replaceChildren(...messages.slice(start, end).map(message => row(message, message.index, channelRowHeight)));
  }

  function openThread(message) {
    state.currentThread = message.index;
    document.querySelector('[data-qa="threads_flexpane"]')?.remove();
    history.replaceState({}, '', `/client/${workspaceId}/${channelId}?thread_ts=${message.ts}&cid=${channelId}`);
    const panel = element('section', { 'data-qa': 'threads_flexpane', 'data-thread-ts': message.ts });
    const header = element('div', { class: 'p-flexpane_header' });
    header.append(element('span', { 'data-qa': 'flexpane-title-container' }, 'Conversa'));
    const close = element('button', { 'data-qa': 'close_flexpane', type: 'button', 'aria-label': 'Fechar' }, 'Close');
    close.addEventListener('click', () => { panel.remove(); state.threadScroller = null; });
    header.append(close);
    panel.append(header);
    const body = element('div', { class: 'p-threads_flexpane' });
    const count = element('div', { class: 'p-threads_flexpane__separator_count' }, `${options.advertisedReplies ?? message.replies.length} respostas`);
    body.append(count);
    const virtual = element('div', { class: 'c-virtual_list c-scrollbar', id: `${channelId}-${message.ts}-thread-list-Thread` });
    const scroller = element('div', { class: 'c-scrollbar__hider', 'data-qa': 'slack_kit_scrollbar' });
    if (options.threadHeight) scroller.style.height = `${options.threadHeight}px`;
    const list = element('div', { class: 'c-virtual_list__scroll_container', 'data-qa': 'slack_kit_list', role: 'list' });
    list.style.height = `${Math.max((message.replies.length + 1) * threadRowHeight, 360)}px`;
    scroller.append(list);
    virtual.append(scroller);
    body.append(virtual);
    panel.append(body);
    document.body.append(panel);
    state.threadScroller = scroller;
    function renderThread() {
      const threadMessages = [message, ...message.replies];
      const start = options.staticThreads ? 0 : Math.max(0, Math.floor(scroller.scrollTop / threadRowHeight) - 1);
      const end = options.staticThreads ? threadMessages.length : Math.min(threadMessages.length, Math.ceil((scroller.scrollTop + scroller.clientHeight) / threadRowHeight) + 1);
      list.replaceChildren(...threadMessages.slice(start, end).map((entry, offset) => {
        const entryIndex = start + offset;
        return row(entry, entryIndex, threadRowHeight, entryIndex === 0, message);
      }));
    }
    scroller.addEventListener('scroll', () => { state.threadScrollEvents += 1; renderThread(); });
    renderThread();
  }

  channelScroller.addEventListener('scroll', () => { state.channelScrollEvents += 1; renderChannel(); });
  channelScroller.scrollTop = options.initialIndex == null ? channelScroller.scrollHeight : options.initialIndex * channelRowHeight;
  renderChannel();
  if (options.preopenIndex != null) openThread(messages[options.preopenIndex]);
}

module.exports = { installSlackFixture };
