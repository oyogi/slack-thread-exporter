#!/usr/bin/env python3
"""Real Firefox toolbar -> persistent Slack panel -> local JSON exports.

Requires marionette_driver (pip) and standard desktop Firefox. FIREFOX_PATH
can select Firefox; otherwise the system executable is used. Playwright's
patched Firefox is unsuitable because it forces background documents visible.
Use --locale en-US or --locale pt-BR to check the browser's real UI language.
This option verifies the installed distribution/language pack; it does not
override Firefox's locale service or the extension's native i18n API.
Only an invented Slack fixture is served. An isolated proxy handles Slack
locally and refuses every other destination; it never forwards Internet traffic.
The OS file chooser is replaced by a test-only picker returning a temporary
path after checking the pending-download feedback. Firefox's extension download
API and disk writes remain real.
"""
import argparse
from datetime import datetime, timedelta, timezone
import http.server
import json
import os
from pathlib import Path
import select
import shutil
import socket
import socketserver
import ssl
import subprocess
import tempfile
import threading
import time
import zipfile

from marionette_driver.marionette import Marionette
from marionette_driver.addons import Addons
from marionette_driver.by import By
from marionette_driver.keys import Keys
from cryptography import x509
from cryptography.x509.oid import NameOID
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa

ROOT = Path(__file__).resolve().parents[1]
ADDON_ID = "slack-thread-exporter@oyogi"
HOST_ID = "slack-thread-exporter-panel"
URL = "https://app.slack.com/client/TEXAMPLE/CDEMOQUESTIONS"
LOCALIZED = {
    "en-US": {"title": "Export threads", "start": "Collect", "ready": "Ready to download.",
              "summary": "2 / 2 threads · 4 replies", "download": "Download JSON",
              "partial": "Download partial JSON",
              "questions": "Questions + answers", "reviews": "Tasks + review feedback",
              "recovered": "Recovered export. Ready to download.",
              "interrupted": "Recovered partial export. Collection was interrupted.",
              "manual_stop": "Stopped by you"},
    "pt-BR": {"title": "Exportar conversas", "start": "Coletar", "ready": "Pronto para baixar.",
              "summary": "2 / 2 conversas · 4 respostas", "download": "Baixar JSON",
              "partial": "Baixar JSON parcial",
              "questions": "Perguntas + respostas", "reviews": "Tarefas + pareceres",
              "recovered": "Exportação recuperada. Pronto para baixar.",
              "interrupted": "Exportação parcial recuperada. A coleta foi interrompida.",
              "manual_stop": "Você parou a coleta"},
}


def wait_for(check, timeout=30):
    deadline = time.monotonic() + timeout
    last = None
    while time.monotonic() < deadline:
        try:
            value = check()
            if value:
                return value
        except Exception as error:
            last = error
        time.sleep(0.1)
    raise AssertionError(f"Condition timed out; last exception: {last}")


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def certificate(folder):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "app.slack.com")])
    now = datetime.now(timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(days=1)).not_valid_after(now + timedelta(days=1))
            .add_extension(x509.SubjectAlternativeName([x509.DNSName("app.slack.com")]), False)
            .sign(key, hashes.SHA256()))
    key_file = folder / "key.pem"
    cert_file = folder / "cert.pem"
    key_file.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    cert_file.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    return cert_file, key_file


class LocalFixture:
    def __init__(self, folder):
        fixture = (ROOT / "tests/slack-fixture.cjs").read_text().replace("module.exports = { installSlackFixture };", "")
        # These page controls model ordinary Slack SPA navigation and focus.
        # They are fixture code only; no extension API is mocked or exposed.
        navigation = r"""
          const channelId = location.pathname.split('/')[3] || 'CDEMOQUESTIONS';
          installSlackFixture({channelCount: 8, replyCount: 2, channelId});
          const navigation = document.createElement('nav');
          navigation.style.cssText = 'display:flex;gap:8px;padding:12px;max-width:860px;align-items:center';
          for (const [id, channel, name, label] of [
            ['fixture-questions', 'CDEMOQUESTIONS', 'fixture-questions', 'Questions'],
            ['fixture-reviews', 'GDEMOREVIEWS', 'fixture-reviews', 'Reviews'],
            ['fixture-other', 'CEXAMPLEOTHER', 'fixture-other', 'Other channel'],
          ]) {
            const button = document.createElement('button');
            button.id = id; button.type = 'button'; button.textContent = label;
            button.addEventListener('click', () => {
              window.fixture.setChannel(channel);
              document.querySelector('[data-qa="channel_name"]').textContent = name;
            });
            navigation.append(button);
          }
          const input = document.createElement('input');
          input.id = 'fixture-focus'; input.placeholder = 'Invented draft';
          input.setAttribute('aria-label', 'Invented draft');
          navigation.append(input);
          document.body.prepend(navigation);
        """
        page = ('<!doctype html><html><head><meta charset="utf-8"><title>Invented Slack fixture</title></head>'
                '<body><script>' + fixture + navigation + '</script></body></html>').encode()
        self.served = []
        self.blocked = []
        state = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                state.served.append(self.path)
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(page)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(page)

            def log_message(self, *_):
                pass

        cert_file, key_file = certificate(folder)
        self.web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(cert_file, key_file)
        self.web.socket = context.wrap_socket(self.web.socket, server_side=True)
        local_port = self.web.server_port

        class Proxy(socketserver.StreamRequestHandler):
            def handle(self):
                first = self.rfile.readline(8192).decode("ascii", "replace").strip()
                while True:
                    line = self.rfile.readline(8192)
                    if line in (b"\r\n", b"\n", b""):
                        break
                if first != "CONNECT app.slack.com:443 HTTP/1.1":
                    state.blocked.append(first.split(" ")[:2])
                    self.wfile.write(b"HTTP/1.1 403 Local test refuses external traffic\r\nContent-Length: 0\r\n\r\n")
                    self.wfile.flush()
                    return
                with socket.create_connection(("127.0.0.1", local_port), timeout=10) as target:
                    self.wfile.write(b"HTTP/1.1 200 Connection established\r\n\r\n")
                    self.wfile.flush()
                    endpoints = [self.connection, target]
                    while True:
                        ready, _, _ = select.select(endpoints, [], [], 30)
                        if not ready:
                            return
                        for source in ready:
                            chunk = source.recv(65536)
                            if not chunk:
                                return
                            (target if source is self.connection else self.connection).sendall(chunk)

        class Server(socketserver.ThreadingTCPServer):
            allow_reuse_address = True
            daemon_threads = True

        self.proxy = Server(("127.0.0.1", 0), Proxy)
        self.proxy_port = self.proxy.server_address[1]
        for server in (self.web, self.proxy):
            threading.Thread(target=server.serve_forever, daemon=True).start()

    def close(self):
        for server in (self.proxy, self.web):
            server.shutdown()
            server.server_close()


def chrome(driver, script, args=()):
    with driver.using_context("chrome"):
        return driver.execute_script(script, script_args=args)


def install_picker(driver, downloads):
    return chrome(driver, r"""
      const target = arguments[0];
      const registrar = Components.manager.QueryInterface(Ci.nsIComponentRegistrar);
      const cid = Components.ID('{97a56f51-e78d-4f61-9253-719e23a0a931}');
      window.__exporterTestPickerCalls = [];
      const Picker = function () {};
      Picker.prototype = {
        QueryInterface: ChromeUtils.generateQI(['nsIFilePicker']),
        init(parent, title, mode) { this.mode = mode; }, appendFilter() {}, appendFilters() {},
        defaultString: '', defaultExtension: '', filterIndex: 0,
        displayDirectory: null, displaySpecialDirectory: '',
        open(callback) {
          window.__exporterTestPickerCalls.push({ filename: this.defaultString, mode: this.mode });
          this.testFilename = `${window.__exporterTestPickerCalls.length}-${this.defaultString || 'export.json'}`;
          window.__exporterTestPickerPending = callback;
        },
        get file() {
          const file = Cc['@mozilla.org/file/local;1'].createInstance(Ci.nsIFile);
          file.initWithPath(target);
          file.append(this.testFilename || this.defaultString || 'export.json');
          return file;
        },
        get fileURL() { return Services.io.newFileURI(this.file); }
      };
      const factory = { createInstance(iid) { return new Picker().QueryInterface(iid); },
        QueryInterface: ChromeUtils.generateQI(['nsIFactory']) };
      registrar.registerFactory(cid, 'Local exporter test picker', '@mozilla.org/filepicker;1', factory);
      window.__exporterTestPickerFactory = factory;
      return true;
    """, [str(downloads)])


def click_action(driver, action_id):
    with driver.using_context("chrome"):
        wait_for(lambda: driver.find_element(By.ID, action_id))
        driver.find_element(By.CSS_SELECTOR, f'#{action_id} .unified-extensions-item-action-button').click()


def assert_source_hidden(driver, source):
    active_before = chrome(driver, "return gBrowser.selectedBrowser.currentURI.spec;")
    assert active_before == "about:blank", active_before
    driver.switch_to_window(source, focus=False)
    # Tab selection is asynchronous across Firefox processes. Observe the
    # real visibility transition; never override it or activate the source.
    state = wait_for(lambda: driver.execute_script("""
      return document.hidden && document.visibilityState === 'hidden'
        ? {hidden: document.hidden, visibility: document.visibilityState} : null;
    """), timeout=5)
    active_after = chrome(driver, "return gBrowser.selectedBrowser.currentURI.spec;")
    assert active_after == active_before, "The test accidentally activated the Slack source tab."
    assert state == {"hidden": True, "visibility": "hidden"}, state


def blank_tab(driver):
    before = set(driver.window_handles)
    chrome(driver, """
      const tab = gBrowser.addTab('about:blank', {
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()
      });
      gBrowser.selectedTab = tab;
    """)
    handle = wait_for(lambda: next(iter(set(driver.window_handles) - before), None))
    driver.switch_to_window(handle, focus=False)
    return handle


def source_panel(driver, source, idle=False):
    driver.switch_to_window(source, focus=False)
    shadow = wait_for(lambda: driver.find_element(By.ID, HOST_ID)).shadow_root
    if idle:
        wait_for(lambda: panel_finished(shadow))
    return shadow


def panel_finished(shadow):
    state = shadow.find_element(By.CSS_SELECTOR, ".panel").get_attribute("data-state")
    return state not in ("running", "stopping") and shadow.find_element(By.ID, "count").is_enabled()


def captured(shadow):
    return int(shadow.find_element(By.ID, "progress").get_property("value") or 0)


def panel_preferences(shadow):
    return {
        "count": int(shadow.find_element(By.ID, "count").get_property("value")),
        "position": "current" if shadow.find_element(By.ID, "position-current").is_selected() else "latest",
        "delayMs": int(shadow.find_element(By.ID, "delay").get_property("value")),
    }


def assert_tabs(driver, expected):
    assert set(driver.window_handles) == expected, "The extension opened or closed an unexpected tab."


def start_collection(shadow, quantity):
    wait_for(lambda: panel_finished(shadow))
    if shadow.find_element(By.ID, "form").get_property("hidden"):
        shadow.find_element(By.ID, "new-collection").click()
    count = shadow.find_element(By.ID, "count")
    count.clear()
    count.send_keys(str(quantity))
    shadow.find_element(By.ID, "start").click()
    wait_for(lambda: not panel_finished(shadow))


def navigate_channel(driver, shadow, route, mode):
    driver.find_element(By.ID, route).click()
    wait_for(lambda: route in shadow.find_element(By.ID, "source").get_property("textContent"))
    if mode:
        wait_for(lambda: mode in shadow.find_element(By.ID, "mode-note").get_property("textContent"))
    assert driver.execute_script("return document.activeElement.id;") == route, "SPA navigation stole page focus."


def assert_touch_target(driver, element):
    rect = driver.execute_script("""
      const input = arguments[0];
      const target = input.type === 'radio' ?
        input.closest('label') || input.getRootNode().querySelector(`label[for="${input.id}"]`) : input;
      const rect = target.getBoundingClientRect();
      return {width: rect.width, height: rect.height};
    """, script_args=[element])
    assert rect["width"] >= 44 and rect["height"] >= 44, rect


def viewport(driver, width=1280, height=800):
    driver.set_window_rect(width=width, height=height + 120)
    extra = driver.execute_script("return {x: outerWidth - innerWidth, y: outerHeight - innerHeight};")
    driver.set_window_rect(width=width + extra["x"], height=height + extra["y"])
    assert driver.execute_script("return [innerWidth, innerHeight];") == [width, height]


def screenshot(driver, directory, name):
    if directory:
        target = Path(directory)
        target.mkdir(parents=True, exist_ok=True)
        path = target / f"{name}.png"
        path.write_bytes(driver.screenshot(format="binary", full=False))
        print(f"SCREENSHOT: {path}", flush=True)


def assert_panel_edges(driver, shadow):
    panel = shadow.find_element(By.CSS_SELECTOR, ".panel")
    rect = driver.execute_script("""
      const rect = arguments[0].getBoundingClientRect();
      return {top: rect.top, right: rect.right, width: rect.width,
              viewport: document.documentElement.clientWidth};
    """, script_args=[panel])
    assert abs(rect["top"]) <= 0.5, rect
    assert abs(rect["viewport"] - rect["right"]) <= 0.5, rect
    assert abs(rect["width"] - min(336, rect["viewport"])) <= 0.5, rect


def assert_json_only(root):
    assert not root.find_elements(By.CSS_SELECTOR, "#markdown"), "A redundant Markdown control remains."
    assert not root.find_elements(By.CSS_SELECTOR, "#monitor"), "The obsolete monitor control remains."
    buttons = root.find_element(By.ID, "downloads").find_elements(By.CSS_SELECTOR, "button")
    assert len(buttons) == 1 and buttons[0].get_attribute("id") == "json"


def download(driver, shadow, downloads):
    before = set(downloads.glob("*.json"))
    button = shadow.find_element(By.ID, "json")
    idle_label = button.text
    button.click()
    wait_for(lambda: chrome(driver, "return Boolean(window.__exporterTestPickerPending);"))
    try:
        assert button.get_attribute("aria-busy") == "true"
        assert button.get_attribute("aria-disabled") == "true"
        assert button.text.strip() and button.text != idle_label
    finally:
        chrome(driver, """
          window.__exporterTestPickerPending.done(Ci.nsIFilePicker.returnOK);
          window.__exporterTestPickerPending = null;
        """)
    file = wait_for(lambda: next(iter(set(downloads.glob("*.json")) - before), None))
    wait_for(lambda: button.get_attribute("aria-busy") != "true")
    assert button.text == idle_label
    payload = json.loads(file.read_text(encoding="utf-8"))
    assert file.name.endswith("-partial.json") == (payload["status"] != "complete")
    wait_for(lambda: shadow.find_element(By.ID, "show-file").is_displayed())
    assert_touch_target(driver, shadow.find_element(By.ID, "show-file"))
    return payload


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--firefox", default=os.environ.get("FIREFOX_PATH"))
    parser.add_argument("--headed", action="store_true", help="Show Firefox on the current desktop.")
    parser.add_argument("--addon", type=Path, help="Install this packaged ZIP instead of zipping extension/ for the test.")
    parser.add_argument("--locale", choices=LOCALIZED, default="en-US",
                        help="Expected native Firefox UI locale; install that distribution or language pack first.")
    parser.add_argument("--screenshots", help="Optional directory for synthetic-data screenshots at 1280 × 800.")
    args = parser.parse_args()
    binary = args.firefox or shutil.which("firefox")
    if not binary or not Path(binary).is_file():
        parser.error("Set FIREFOX_PATH to a standard Firefox desktop binary (not the Playwright-patched build).")
    with tempfile.TemporaryDirectory(prefix="slack-extension-entry-") as temp:
        folder = Path(temp)
        profile = folder / "profile"
        downloads = folder / "downloads"
        profile.mkdir()
        downloads.mkdir()
        fixture = LocalFixture(folder)
        port = free_port()
        prefs = {
            "marionette.port": port,
            "network.proxy.type": 1,
            "network.proxy.http": "127.0.0.1",
            "network.proxy.http_port": fixture.proxy_port,
            "network.proxy.ssl": "127.0.0.1",
            "network.proxy.ssl_port": fixture.proxy_port,
            "network.proxy.no_proxies_on": "",
            "network.trr.mode": 5,
            "browser.startup.homepage": "about:blank",
            "browser.startup.homepage_override.mstone": "ignore",
            "browser.shell.checkDefaultBrowser": False,
            "browser.aboutwelcome.enabled": False,
            "browser.newtabpage.enabled": False,
            "browser.download.dir": str(downloads),
            "browser.download.folderList": 2,
            "browser.download.useDownloadDir": True,
            "browser.download.alwaysOpenPanel": False,
            "extensions.update.enabled": False,
            "datareporting.policy.dataSubmissionEnabled": False,
            "toolkit.telemetry.enabled": False,
            "network.captive-portal-service.enabled": False,
            "network.connectivity-service.enabled": False,
        }
        (profile / "user.js").write_text("\n".join(f"user_pref({json.dumps(k)}, {json.dumps(v)});" for k, v in prefs.items()))
        log = (folder / "firefox.log").open("w")
        # Firefox 159 replaced the command-line flag. Keep both for older ESR builds.
        process = subprocess.Popen(
            [binary, *([] if args.headed else ["-headless"]), "-no-remote", "-profile", str(profile), "-marionette",
             "--remote-allow-system-access", "about:blank"],
            stdout=log, stderr=log,
            env={**os.environ, "MOZ_HEADLESS_WIDTH": "1440", "MOZ_HEADLESS_HEIGHT": "1000",
                 "MOZ_REMOTE_ALLOW_SYSTEM_ACCESS": "1"},
        )
        driver = None
        try:
            def can_connect():
                if process.poll() is not None:
                    raise RuntimeError("Firefox exited before Marionette was ready.")
                try:
                    with socket.create_connection(("127.0.0.1", port), timeout=0.2):
                        return True
                except OSError:
                    return False
            wait_for(can_connect)
            driver = Marionette(port=port, socket_timeout=15)
            driver.start_session({"acceptInsecureCerts": True})
            driver.timeout.page_load = 30
            driver.timeout.script = 30
            patched = chrome(driver, """
              try {
                Cc['@mozilla.org/chrome/chrome-registry;1'].getService(Ci.nsIChromeRegistry)
                  .convertChromeURL(Services.io.newURI('chrome://juggler/content/content/main.js'));
                return true;
              } catch (_) { return false; }
            """)
            assert not patched, "Playwright's Firefox forces background tabs visible. Select standard Firefox with FIREFOX_PATH."
            native_locale = chrome(driver, "return Services.locale.appLocaleAsBCP47;")
            assert native_locale == args.locale, (
                f"Expected Firefox UI locale {args.locale}, got {native_locale}. "
                "Use the matching Firefox distribution or installed language pack."
            )
            localized = LOCALIZED[args.locale]
            addon = args.addon.resolve() if args.addon else folder / "extension.zip"
            if not args.addon:
                with zipfile.ZipFile(addon, "w", zipfile.ZIP_DEFLATED) as archive:
                    for file in (ROOT / "extension").rglob("*"):
                        if file.is_file():
                            archive.write(file, file.relative_to(ROOT / "extension"))
            with zipfile.ZipFile(addon) as archive:
                installed_manifest = json.loads(archive.read("manifest.json"))
            assert "activeTab" not in installed_manifest["permissions"]
            assert installed_manifest["host_permissions"] == ["https://app.slack.com/*"]
            assert Addons(driver).install(str(addon), temp=True) == ADDON_ID
            if args.headed:
                assert not chrome(driver, "return Services.appinfo.isHeadless;"), "Firefox is running headless."
            print(f"Firefox {native_locale}: {addon.name} v{installed_manifest['version']} (headed={args.headed})", flush=True)
            viewport(driver)
            driver.navigate(URL)
            wait_for(lambda: driver.find_element(By.CSS_SELECTOR, '.p-message_pane [data-qa="message_container"]'))
            assert driver.get_url() == URL
            source = driver.current_window_handle
            expected_tabs = set(driver.window_handles)
            assert not driver.find_elements(By.ID, HOST_ID)
            print("PASS: real temporary add-on installed; unactivated fixture has no injected panel.", flush=True)
            action_id = chrome(driver, r"""
              const id = arguments[0].replace(/[^a-zA-Z0-9_-]/g, '_') + '-browser-action';
              CustomizableUI.addWidgetToArea(id, CustomizableUI.AREA_NAVBAR);
              return id;
            """, [ADDON_ID])
            click_action(driver, action_id)
            shadow = source_panel(driver, source, idle=True)
            assert_tabs(driver, expected_tabs)
            assert_panel_edges(driver, shadow)
            assert_json_only(shadow)
            assert shadow.find_element(By.ID, "title").text == localized["title"]
            assert shadow.find_element(By.ID, "start").text == localized["start"]
            assert shadow.find_element(By.ID, "count").get_property("value") == "10"
            for control, expected in [("increase", "11"), ("decrease", "10")]:
                step = shadow.find_element(By.ID, control)
                assert_touch_target(driver, step)
                step.click()
                assert shadow.find_element(By.ID, "count").get_property("value") == expected
                assert shadow.find_element(By.ID, "count-range").get_property("value") == expected
            assert shadow.find_element(By.ID, "delay").get_property("value") == "500"
            assert not shadow.find_elements(By.CSS_SELECTOR, "select")

            # Exercise browser-native radio/range keyboard interaction, not
            # programmatic value assignment or synthetic extension events.
            latest = shadow.find_element(By.ID, "position-latest")
            current = shadow.find_element(By.ID, "position-current")
            assert latest.is_selected() and not current.is_selected()
            latest.click()
            latest.send_keys(Keys.ARROW_RIGHT)
            assert current.is_selected()
            current.send_keys(Keys.ARROW_LEFT)
            assert latest.is_selected()
            loading = shadow.find_element(By.ID, "loading-options")
            loading.find_element(By.CSS_SELECTOR, "summary").click()
            delay = shadow.find_element(By.ID, "delay")
            assert delay.get_attribute("type") == "range"
            delay.send_keys(Keys.ARROW_RIGHT)
            assert delay.get_property("value") == "600"
            assert "600" in shadow.find_element(By.ID, "delay-value").text
            delay.send_keys(Keys.ARROW_LEFT)
            assert delay.get_property("value") == "500"
            for element_id in ("count", "delay", "position-latest", "position-current", "start", "minimize"):
                assert_touch_target(driver, shadow.find_element(By.ID, element_id))
            loading.find_element(By.CSS_SELECTOR, "summary").click()
            print("PASS: actual toolbar opened only the Slack panel; native radios, 500 ms slider and touch targets passed.", flush=True)

            # The fixture's ordinary page buttons perform SPA navigation. The
            # extension must follow source/mode without another toolbar click.
            assert shadow.find_element(By.ID, "mode-threads").is_selected()
            loading.find_element(By.CSS_SELECTOR, "summary").click()
            shadow.find_element(By.ID, "mode-questions").click()
            navigate_channel(driver, shadow, "fixture-reviews", None)
            wait_for(lambda: shadow.find_element(By.ID, "mode-threads").is_selected())
            shadow.find_element(By.ID, "mode-reviews").click()
            navigate_channel(driver, shadow, "fixture-other", None)
            wait_for(lambda: shadow.find_element(By.ID, "mode-threads").is_selected())
            messages = shadow.find_element(By.ID, "mode-threads")
            questions = shadow.find_element(By.ID, "mode-questions")
            reviews = shadow.find_element(By.ID, "mode-reviews")
            messages.click()
            messages.send_keys(Keys.ARROW_RIGHT)
            assert questions.is_selected()
            questions.send_keys(Keys.ARROW_RIGHT)
            assert reviews.is_selected()
            reviews.send_keys(Keys.ARROW_LEFT)
            questions.send_keys(Keys.ARROW_LEFT)
            assert messages.is_selected()
            for element in (messages, questions, reviews):
                assert_touch_target(driver, element)
            navigate_channel(driver, shadow, "fixture-questions", localized["questions"])
            loading.find_element(By.CSS_SELECTOR, "summary").click()
            assert not shadow.find_element(By.ID, "mode-field").is_displayed()

            # Minimized navigation and React-style removal must not reopen the
            # panel or take focus from the page's invented draft input.
            shadow.find_element(By.ID, "minimize").click()
            assert shadow.find_element(By.CSS_SELECTOR, ".panel").get_property("hidden")
            navigate_channel(driver, shadow, "fixture-reviews", localized["reviews"])
            assert shadow.find_element(By.CSS_SELECTOR, ".panel").get_property("hidden")
            draft = driver.find_element(By.ID, "fixture-focus")
            draft.click()
            draft.send_keys("Invented draft stays here")
            driver.execute_script("document.getElementById(arguments[0]).remove();", script_args=[HOST_ID])
            shadow = source_panel(driver, source, idle=True)
            assert shadow.find_element(By.CSS_SELECTOR, ".panel").get_property("hidden")
            assert shadow.find_element(By.ID, "reopen").is_displayed()
            assert driver.execute_script("return document.activeElement.id;") == "fixture-focus"
            assert len(driver.find_elements(By.ID, HOST_ID)) == 1
            navigate_channel(driver, shadow, "fixture-questions", localized["questions"])
            assert shadow.find_element(By.CSS_SELECTOR, ".panel").get_property("hidden")
            shadow.find_element(By.ID, "reopen").click()
            assert not shadow.find_element(By.CSS_SELECTOR, ".panel").get_property("hidden")
            assert_tabs(driver, expected_tabs)
            screenshot(driver, args.screenshots, "01-controls")
            print("PASS: SPA channel/mode changes and removed-host recovery preserved page focus and minimized state.", flush=True)

            start_collection(shadow, 2)
            assert_tabs(driver, expected_tabs)
            wait_for(lambda: shadow.find_element(By.ID, "detail").is_displayed()
                     and shadow.find_element(By.ID, "detail").text.strip())
            blank = blank_tab(driver)  # Deliberately opened by the test, not by the extension.
            expected_tabs.add(blank)
            assert_source_hidden(driver, source)
            wait_for(lambda: panel_finished(shadow), timeout=75)
            assert_source_hidden(driver, source)
            assert shadow.find_element(By.ID, "summary").get_property("textContent") == localized["summary"]
            assert shadow.find_element(By.ID, "status").get_property("textContent") == localized["ready"]
            assert_tabs(driver, expected_tabs)
            driver.switch_to_window(source, focus=True)
            assert not shadow.find_element(By.ID, "progress").is_displayed()
            assert not shadow.find_element(By.ID, "form").is_displayed()
            assert shadow.find_element(By.ID, "new-collection").get_attribute("aria-expanded") == "false"
            assert_touch_target(driver, shadow.find_element(By.ID, "new-collection"))
            screenshot(driver, args.screenshots, "02-complete")
            print(f"PASS: native {native_locale} panel completed 2 parents and 4 replies while Slack was hidden, without opening tabs.", flush=True)

            # Reload while another tab is active. Activation and the finished
            # result must restore automatically without focusing the source.
            driver.switch_to_window(blank, focus=True)
            driver.switch_to_window(source, focus=False)
            driver.refresh()
            shadow = source_panel(driver, source)
            assert_source_hidden(driver, source)
            assert driver.execute_script("return document.activeElement.id;") != HOST_ID
            assert_tabs(driver, expected_tabs)
            driver.switch_to_window(source, focus=True)
            wait_for(lambda: shadow.find_element(By.ID, "status").get_property("textContent") == localized["recovered"])
            assert_json_only(shadow)
            install_picker(driver, downloads)
            data = download(driver, shadow, downloads)
            assert data["status"] == "complete"
            assert data["counts"]["captured_threads"] == 2
            assert data["counts"]["captured_replies"] == 4
            assert [item["parent"]["text"] for item in data["threads"]] == ["Question summary 6", "Question summary 7"]
            assert data["threads"][0]["question"]["text"].startswith("Structured question")
            print("PASS: reload automatically restored the finished panel/export without focus or toolbar use; real JSON download passed.", flush=True)

            # Download a live snapshot without stopping, then keep collecting
            # in the hidden source and explicitly stop through the same panel.
            start_collection(shadow, 8)
            wait_for(lambda: captured(shadow) >= 1 and not shadow.find_element(By.ID, "downloads").get_property("hidden"))
            live = download(driver, shadow, downloads)
            assert live["status"] == "partial"
            assert 0 < live["counts"]["captured_threads"] < 8
            assert not panel_finished(shadow), "Downloading a snapshot stopped the collection."
            screenshot(driver, args.screenshots, "03-live-partial")
            before_hidden = captured(shadow)
            driver.switch_to_window(blank, focus=True)
            assert_source_hidden(driver, source)
            wait_for(lambda: captured(shadow) > before_hidden)
            assert_source_hidden(driver, source)
            driver.switch_to_window(source, focus=True)
            shadow.find_element(By.ID, "stop").click()
            wait_for(lambda: panel_finished(shadow))
            partial = download(driver, shadow, downloads)
            assert partial["status"] == "stopped"
            assert 0 < partial["counts"]["captured_threads"] < 8
            assert partial["counts"]["captured_threads"] >= live["counts"]["captured_threads"]
            assert_tabs(driver, expected_tabs)
            print("PASS: live partial download kept collection running; hidden-tab progress, Stop and final partial download passed.", flush=True)

            # After two progress updates, reload the hidden document. Earlier
            # checkpoints must survive even if the latest update was in flight.
            start_collection(shadow, 8)
            driver.switch_to_window(blank, focus=True)
            assert_source_hidden(driver, source)
            wait_for(lambda: captured(shadow) >= 2)
            assert_source_hidden(driver, source)
            driver.refresh()
            shadow = source_panel(driver, source)
            assert_source_hidden(driver, source)
            assert driver.execute_script("return document.activeElement.id;") != HOST_ID
            driver.switch_to_window(source, focus=True)
            wait_for(lambda: shadow.find_element(By.ID, "status").get_property("textContent") == localized["interrupted"])
            assert localized["manual_stop"] not in shadow.find_element(By.ID, "warning").get_property("textContent")
            interrupted = download(driver, shadow, downloads)
            assert interrupted["status"] != "complete"
            assert len(interrupted["threads"]) > 0
            assert interrupted["stop_reason"] == "source_tab_reloaded"
            assert localized["manual_stop"] not in "\n".join(interrupted.get("warnings", []))
            assert_tabs(driver, expected_tabs)
            print("PASS: reloading hidden Slack interrupted the run and automatically recovered a downloadable checkpoint in its panel.", flush=True)

            shadow.find_element(By.ID, "clear").click()
            wait_for(lambda: shadow.find_element(By.ID, "downloads").get_property("hidden"))
            driver.refresh()
            shadow = source_panel(driver, source, idle=True)
            assert shadow.find_element(By.ID, "downloads").get_property("hidden")
            assert shadow.find_element(By.ID, "summary").get_property("hidden")
            assert driver.execute_script("return document.activeElement.id;") != HOST_ID
            assert_tabs(driver, expected_tabs)
            shadow.find_element(By.ID, "minimize").click()
            driver.switch_to_window(blank, focus=True)
            click_action(driver, action_id)
            wait_for(lambda: chrome(driver, "return gBrowser.selectedBrowser.currentURI.spec;").startswith("https://app.slack.com/client/"))
            shadow = source_panel(driver, source, idle=True)
            assert not shadow.find_element(By.CSS_SELECTOR, ".panel").get_property("hidden")
            assert_tabs(driver, expected_tabs)
            print("PASS: Clear persisted; the toolbar on a non-Slack tab reopened the existing Slack panel without creating tabs.", flush=True)

            # A remains mounted with its old form. Only real controls in B
            # change collection preferences; no extension storage is mocked.
            old_preferences = panel_preferences(shadow)
            second_source = blank_tab(driver)
            expected_tabs.add(second_source)
            driver.navigate(URL)
            second_panel = source_panel(driver, second_source, idle=True)
            wait_for(lambda: panel_preferences(second_panel) == old_preferences)
            if second_panel.find_element(By.CSS_SELECTOR, ".panel").get_property("hidden"):
                second_panel.find_element(By.ID, "reopen").click()
            second_count = second_panel.find_element(By.ID, "count")
            second_count.clear()
            second_count.send_keys("30")
            second_panel.find_element(By.ID, "position-current").click()
            second_panel.find_element(By.ID, "loading-options").find_element(By.CSS_SELECTOR, "summary").click()
            second_delay = second_panel.find_element(By.ID, "delay")
            second_delay.send_keys(Keys.HOME)
            second_delay.send_keys(Keys.ARROW_RIGHT * 9)
            wanted_preferences = {"count": 30, "position": "current", "delayMs": 1200}
            assert panel_preferences(second_panel) == wanted_preferences
            # Let the real 150 ms UI debounce finish before destroying B.
            # Persistence is proved below by controls in fresh documents.
            time.sleep(1)
            driver.refresh()
            second_panel = source_panel(driver, second_source, idle=True)
            wait_for(lambda: panel_preferences(second_panel) == wanted_preferences)

            driver.switch_to_window(source, focus=True)
            shadow = source_panel(driver, source, idle=True)
            assert panel_preferences(shadow) == old_preferences
            assert old_preferences != wanted_preferences
            shadow.find_element(By.ID, "minimize").click()
            assert shadow.find_element(By.CSS_SELECTOR, ".panel").get_property("hidden")
            time.sleep(1)
            driver.switch_to_window(second_source, focus=True)
            driver.refresh()
            second_panel = source_panel(driver, second_source, idle=True)
            wait_for(lambda: second_panel.find_element(By.CSS_SELECTOR, ".panel").get_property("hidden"))
            # Check before reopening: an old whole-form write from A must not
            # be hidden by a later write from B's correctly populated form.
            assert panel_preferences(second_panel) == wanted_preferences
            second_panel.find_element(By.ID, "reopen").click()
            assert not second_panel.find_element(By.CSS_SELECTOR, ".panel").get_property("hidden")
            assert panel_preferences(second_panel) == wanted_preferences
            time.sleep(1)
            driver.refresh()
            second_panel = source_panel(driver, second_source, idle=True)
            wait_for(lambda: panel_preferences(second_panel) == wanted_preferences)
            assert not second_panel.find_element(By.CSS_SELECTOR, ".panel").get_property("hidden")
            assert_tabs(driver, expected_tabs)
            print("PASS: B retained 30/current/1200 across reloads; minimizing stale A and reopening B preserved the newer collection preferences.", flush=True)
            chooser_calls = chrome(driver, "return window.__exporterTestPickerCalls;")
            assert len(chooser_calls) == 4
            assert all(call["mode"] == 1 for call in chooser_calls), chooser_calls
            assert all(call["filename"].endswith(".json") for call in chooser_calls), chooser_calls
            print(json.dumps({"browser": chrome(driver, "return Services.appinfo.version;"), "addon_id": ADDON_ID,
                              "native_locale": native_locale, "panel_edges": "top=0; right=0; width=336",
                              "manifest_permissions": installed_manifest["permissions"],
                              "host_permissions": installed_manifest["host_permissions"],
                              "local_fixture_requests": len(fixture.served), "downloaded_files": 4,
                              "extension_created_tabs": 0, "delay_default_ms": 500,
                              "native_radio_range_keyboard": True, "touch_targets": True,
                              "hidden_source": True, "live_partial_download": True,
                              "spa_context_updates": True, "removed_host_recovery": True,
                              "reload_checkpoint_recovery": True, "automatic_restore_without_focus": True,
                              "download_busy_feedback": True,
                              "cross_tab_preferences": True,
                              "native_file_picker": "test replacement; actual OS chooser not exercised",
                              "live_slack": False}), flush=True)
        except Exception:
            log.flush()
            print((folder / "firefox.log").read_text()[-4500:], flush=True)
            if driver:
                try:
                    print("PAGE", driver.get_url(), driver.execute_script("return document.body.innerText.slice(0,1000)"), flush=True)
                    diagnostic = driver.find_element(By.ID, HOST_ID).shadow_root
                    print("PANEL", {key: diagnostic.find_element(By.ID, key).get_property("textContent")
                                    for key in ("status", "summary", "warning")}, flush=True)
                except Exception:
                    pass
            raise
        finally:
            if driver:
                try:
                    driver.delete_session()
                except Exception:
                    pass
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
            fixture.close()
            log.close()


if __name__ == "__main__":
    main()
