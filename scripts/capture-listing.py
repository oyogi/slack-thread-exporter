#!/usr/bin/env python3
"""Render current panel screenshots over invented Slack-like messages (no network)."""
import argparse
import base64
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / "extension"
ASSETS = ROOT / "publishing/assets"
SCRIPTS = ("bootstrap.js", "i18n.js", "dom.js", "export.js", "collector.js",
           "checkpoints.js", "jobs.js", "panel.js")

MOCK = r"""({catalog, locale, icon}) => {
  const listeners = [];
  const records = window.demo = { job: null, downloads: [], preferences: {
    count: 10, position: 'latest', mode: 'threads', delayMs: 500, minimized: false
  }};
  window.__SlackExportPageId = 'demo-document';
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function(options) {
    return attach.call(this, { ...options, mode: 'open' });
  };
  window.browser = {
    i18n: { getUILanguage: () => locale, getMessage: (key, values = []) =>
      (catalog[key]?.message || '').replace(/\$(\d+)/g, (_, n) => String(values[Number(n)-1] ?? '')) },
    runtime: { id: 'slack-thread-exporter@oyogi', getURL: () => icon,
      onMessage: { addListener: listener => listeners.push(listener) },
      async sendMessage(message) {
        switch (message.type) {
          case 'SE_PAGE_READY': return { ok: true };
          case 'SE_ROUTE_CHANGED':
            for (const listener of listeners) await listener({ type: 'SE_CONTEXT_CHANGED' });
            return { ok: true };
          case 'SE_GET_JOB': return { ok: true, job: records.job };
          case 'SE_SAVE_PREFERENCES': Object.assign(records.preferences, message.patch);
            return { ok: true, preferences: records.preferences };
          case 'SE_RUN_BEGIN': records.job = { id: 'demo-run', source: message.source,
            options: message.options, state: 'running', dataset: null };
            return { ok: true, runId: 'demo-run' };
          case 'SE_RUN_CHECKPOINT': Object.assign(records.job, { dataset: message.dataset,
            progress: message.progress }); return { ok: true };
          case 'SE_RUN_END': Object.assign(records.job, { dataset: message.dataset,
            progress: message.progress, state: 'finished' }); return { ok: true };
          case 'SE_DOWNLOAD': records.downloads.push(message); return { ok: true, id: 1 };
          default: return { ok: false, error: 'Unexpected test action: ' + message.type };
        }
      } },
    storage: { local: { async get(key) { return { [key]: key === 'slackExportPreferences'
      ? records.preferences : null }; } }, onChanged: { addListener() {} } }
  };
}"""

# Only the fixture is styled. The exporter panel uses its production CSS.
FIXTURE_STYLE = """
body { background:#f5f6f8; color:#23252a; font:15px/1.5 Arial,sans-serif; margin:0; }
.demo-top { height:52px; background:#4a154b; color:white; padding:15px 24px; font-weight:bold; }
.demo-sidebar { position:absolute; left:0; top:52px; width:204px; bottom:0; background:#3f0e40;
  color:#eadfec; padding:24px 18px; font-size:15px; }
.demo-sidebar b { color:white; font-size:16px; }
.demo-sidebar p { margin:22px 0 8px; font-size:12px; color:#dbc6dd; }
.demo-sidebar span { display:block; padding:7px 10px; }
.demo-sidebar .selected { background:#734077; border-radius:6px; color:white; font-weight:bold; }
[data-qa=channel_name] { margin-left:204px; padding:18px 24px; background:white;
  border-bottom:1px solid #d9dce0; font-size:19px; font-weight:bold; }
.p-message_pane { margin-left:204px; width:736px; padding:12px 24px;
  background:white; min-height:calc(100vh - 115px); }
.p-message_pane .c-scrollbar__hider { height:568px; }
.c-virtual_list__item { padding:12px 2px; border-bottom:1px solid #e6e8eb; }
[data-qa=message_sender_name] { font-size:15px; background:none; border:0; padding:0; font-weight:bold; color:#24262b; }
.c-timestamp { font-size:12px; color:#7a7f89; text-decoration:none; }
[data-qa=reply_bar_count] { color:#1264a3; font-weight:bold; border:none;
  background:transparent; padding:2px 0; font-size:13px; }
[data-qa=threads_flexpane] { top:114px; left:600px; width:342px; background:white; border:1px solid #ddd; }
.p-flexpane_header { display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #ddd; }
@media (prefers-color-scheme: dark) {
  body, .p-message_pane, [data-qa=channel_name], [data-qa=threads_flexpane] {
    color-scheme:dark; background:#1a1d21; color:#e8e9ea;
  }
  .c-virtual_list__item, [data-qa=channel_name], [data-qa=threads_flexpane], .p-flexpane_header {
    border-color:#41454b;
  }
  [data-qa=message_sender_name] { color:#f1f1f2; }
  .c-timestamp { color:#b7b9bc; }
  [data-qa=reply_bar_count] { color:#81c9ff; }
}
"""

DECORATE = """locale => {
  const en = locale === 'en-US';
  const names = ['Alex', 'Morgan', 'Sam', 'Taylor', 'Jordan', 'Casey', 'Robin'];
  const texts = en ? ['Draft the export format for our demo.', 'Can the file include thread replies?',
    'Keep timestamps as strings in the output.', 'Let’s test partial exports before release.',
    'What should happen if a channel changes?', 'Check the result in the sample project.',
    'The latest export is ready for review.'] : ['Prepare o formato de exportação da demonstração.',
    'O arquivo pode incluir respostas das conversas?', 'Mantenha as datas e os identificadores no arquivo.',
    'Vamos testar a exportação parcial.', 'O que acontece se o canal mudar?',
    'Confira o resultado no projeto de exemplo.', 'A exportação está pronta para revisão.'];
  fixture.messages.forEach((message, i) => {
    message.author = names[i]; message.text = texts[i];
    message.replies.forEach((reply, j) => {
      reply.author = names[(i+j+1)%names.length];
      reply.text = (en ? ['Yes, include the full conversation.', 'Sounds good for the demonstration.'] :
        ['Sim, inclua a conversa completa.', 'Tudo certo para a demonstração.'])[j];
    });
  });
  fixture.renderChannel();
  const header = document.createElement('div'); header.className = 'demo-top';
  header.textContent = en ? 'Demo workspace — synthetic conversation' : 'Workspace de demonstração — conversa fictícia';
  document.body.prepend(header);
  const side = document.createElement('aside'); side.className = 'demo-sidebar';
  side.innerHTML = en ? '<b>Demo workspace</b><p>Channels</p><span># general</span><span class="selected"># project-demo</span><span># feedback</span>' :
    '<b>Demonstração</b><p>Canais</p><span># geral</span><span class="selected"># projeto-demo</span><span># feedback</span>';
  document.body.append(side);
  document.querySelector('[data-qa=channel_name]').textContent = en ? '# project-demo' : '# projeto-demo';
  if (en) document.querySelectorAll('[data-qa=reply_bar_count]').forEach(button => {
    button.textContent = '2 replies';
  });
}"""


def capture_readme(page, panel, language, theme):
    """Show the settings and progress of the same four-thread export."""
    docs = ROOT / "docs"
    docs.mkdir(exist_ok=True)
    suffix = language + ("-dark" if theme == "dark" else "")
    panel.locator("#count").fill("4")
    panel.locator("#loading-options summary").click()
    page.locator(".demo-top").click()
    view = panel.locator(".panel")
    view.screenshot(path=docs / f"settings-{suffix}.png", animations="disabled")
    panel.locator("#start").click()
    panel.locator("#downloads").wait_for(state="visible", timeout=20000)
    panel.locator("#summary").filter(has_text="4 replies" if language == "en" else "4 respostas").wait_for(timeout=15000)
    page.mouse.move(20, 20)
    view.screenshot(path=docs / f"progress-{suffix}.png", animations="disabled")
    print(f"Captured {language} {theme} README panels with synthetic messages")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--readme", action="store_true", help="Generate light and dark README panels in docs/")
    args = parser.parse_args()
    ASSETS.mkdir(parents=True, exist_ok=True)
    fixture = (ROOT / "tests/slack-fixture.cjs").read_text().replace(
        "module.exports = { installSlackFixture };", "")
    icon = "data:image/svg+xml;base64," + base64.b64encode(
        (EXTENSION / "icons/icon.svg").read_bytes()).decode()
    with sync_playwright() as playwright:
        if os.environ.get("CHROMIUM_PATH"):
            browser = playwright.chromium.launch(executable_path=os.environ["CHROMIUM_PATH"])
        else:
            browser = playwright.firefox.launch()
        try:
            variants = [("en", "en-US", "light"), ("pt_BR", "pt-BR", "dark")]
            if args.readme:
                variants.extend([("en", "en-US", "dark"), ("pt_BR", "pt-BR", "light")])
            for language, locale, theme in variants:
                page = browser.new_page(viewport={"width": 1280, "height": 800}, color_scheme=theme,
                                        device_scale_factor=2 if args.readme else 1)
                page.route("**/*", lambda route: route.fulfill(content_type="text/html",
                    body='<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>')
                    if route.request.is_navigation_request() else route.abort())
                page.goto("https://app.slack.com/client/TEXAMPLE/CDEMO")
                catalog = json.loads((EXTENSION / "_locales" / language / "messages.json").read_text())
                page.evaluate(MOCK, {"catalog": catalog, "locale": locale, "icon": icon})
                page.add_script_tag(content=fixture)
                page.evaluate("installSlackFixture({channelId:'CDEMO',channelCount:7,replyCount:2,staticChannel:true})")
                page.evaluate(DECORATE, locale)
                page.add_style_tag(content=FIXTURE_STYLE)
                page.evaluate("fixture.channelScroller.scrollTop=fixture.channelScroller.scrollHeight")
                for name in SCRIPTS:
                    page.add_script_tag(path=EXTENSION / name)
                panel = page.locator("#slack-thread-exporter-panel")
                page.wait_for_function("!document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#start').disabled")
                assert panel.evaluate("host => host.style.colorScheme") == theme
                if args.readme:
                    capture_readme(page, panel, language, theme)
                    page.close()
                    continue
                count = panel.locator("#count")
                count.fill("50" if language == "en" else "4")
                assert panel.locator("#count-range").input_value() == count.input_value()
                if language == "en":
                    panel.locator("#loading-options summary").click()
                    page.locator(".demo-top").click()
                    page.evaluate("document.querySelectorAll('[data-qa=reply_bar_count]').forEach(b=>b.textContent='2 replies')")
                    name = "01-controls-en.png"
                else:
                    panel.locator("#position-current").check()
                    panel.locator("#start").click()
                    panel.locator("#downloads").wait_for(state="visible", timeout=20000)
                    page.wait_for_function("document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#summary').textContent.includes('4 respostas')", timeout=15000)
                    page.evaluate("document.querySelector('[data-qa=close_flexpane]')?.replaceChildren('Fechar')")
                    name = "02-partial-pt-BR.png"
                page.screenshot(path=str(ASSETS / name), animations="disabled")
                print(f"Captured {name} (1280x800, synthetic fixture)")
                page.close()
        finally:
            browser.close()


if __name__ == "__main__":
    main()
