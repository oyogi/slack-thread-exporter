#!/usr/bin/env python3
"""Real Firefox toolbar -> hidden Slack DOM collection -> durable export monitor.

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
from cryptography import x509
from cryptography.x509.oid import NameOID
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa

ROOT = Path(__file__).resolve().parents[1]
ADDON_ID = "slack-thread-exporter@yogi.local"
URL = "https://app.slack.com/client/TEXAMPLE/C0ATDK81Z9N"
LOCALIZED = {
    "en-US": {"title": "Slack export", "start": "Collect", "ready": "Ready to save.",
              "summary": "2 / 2 threads · 4 replies", "download": "Download export",
              "partial": "Download partial export",
              "reading_replies": "Reading replies for message 2 of 10 (3/4)…"},
    "pt-BR": {"title": "Exportação do Slack", "start": "Coletar", "ready": "Pronto para baixar.",
              "summary": "2 / 2 conversas · 4 respostas", "download": "Baixar exportação",
              "partial": "Baixar exportação parcial",
              "reading_replies": "Lendo respostas da mensagem 2 de 10 (3/4)…"},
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
        page = ('<!doctype html><html><head><meta charset="utf-8"><title>Invented Slack fixture</title></head>'
                '<body><script>' + fixture + '\ninstallSlackFixture({channelCount: 5, replyCount: 2});</script></body></html>').encode()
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
          window.__exporterTestPickerPending = callback;
        },
        get file() {
          const file = Cc['@mozilla.org/file/local;1'].createInstance(Ci.nsIFile);
          file.initWithPath(target);
          file.append(this.defaultString || 'export.txt');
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


def monitor_handle(driver):
    for handle in driver.window_handles:
        # Reading a background context must not activate its tab.
        driver.switch_to_window(handle, focus=False)
        url = driver.get_url()
        if url.startswith("moz-extension://") and "/monitor.html" in url:
            return handle
    return None


def enter_monitor(driver):
    handle = wait_for(lambda: monitor_handle(driver))
    driver.switch_to_window(handle, focus=False)
    wait_for(lambda: driver.find_element(By.ID, "monitor"))
    return handle


def monitor_state(driver):
    return driver.find_element(By.ID, "monitor").get_attribute("data-state")


def assert_source_hidden(driver, source, monitor):
    active_before = chrome(driver, "return gBrowser.selectedBrowser.currentURI.spec;")
    assert "/monitor.html" in active_before, active_before
    driver.switch_to_window(source, focus=False)
    state = driver.execute_script("return {hidden: document.hidden, visibility: document.visibilityState};")
    active_after = chrome(driver, "return gBrowser.selectedBrowser.currentURI.spec;")
    driver.switch_to_window(monitor, focus=False)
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


def source_panel(driver, source):
    driver.switch_to_window(source, focus=False)
    shadow = wait_for(lambda: driver.find_element(By.ID, "slack-thread-exporter-panel")).shadow_root
    wait_for(lambda: shadow.find_element(By.ID, "count").is_enabled())
    return shadow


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
    buttons = root.find_element(By.ID, "downloads").find_elements(By.CSS_SELECTOR, "button")
    assert len(buttons) == 1 and buttons[0].get_attribute("id") == "json"


def download(driver, downloads):
    before = set(downloads.glob("*.json"))
    button = driver.find_element(By.ID, "json")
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
    return json.loads(file.read_text())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--firefox", default=os.environ.get("FIREFOX_PATH"))
    parser.add_argument("--locale", choices=LOCALIZED, default="en-US",
                        help="Expected native Firefox UI locale; install that distribution or language pack first.")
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
        process = subprocess.Popen([binary, "-headless", "-no-remote", "-profile", str(profile), "-marionette", "--remote-allow-system-access", "about:blank"], stdout=log, stderr=log)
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
            addon = folder / "extension.zip"
            with zipfile.ZipFile(addon, "w", zipfile.ZIP_DEFLATED) as archive:
                for file in (ROOT / "extension").rglob("*"):
                    if file.is_file():
                        archive.write(file, file.relative_to(ROOT / "extension"))
            assert Addons(driver).install(str(addon), temp=True) == ADDON_ID
            driver.navigate(URL)
            wait_for(lambda: driver.find_element(By.CSS_SELECTOR, '.p-message_pane [data-qa="message_container"]'))
            assert driver.get_url() == URL
            source = driver.current_window_handle
            print("PASS: real temporary add-on installed; synthetic Slack loaded through local-only proxy.", flush=True)
            action_id = chrome(driver, r"""
              const id = arguments[0].replace(/[^a-zA-Z0-9_-]/g, '_') + '-browser-action';
              CustomizableUI.addWidgetToArea(id, CustomizableUI.AREA_NAVBAR);
              return id;
            """, [ADDON_ID])
            click_action(driver, action_id)
            shadow = source_panel(driver, source)
            assert_panel_edges(driver, shadow)
            assert_json_only(shadow)
            assert shadow.find_element(By.ID, "title").text == localized["title"]
            assert shadow.find_element(By.ID, "start").text == localized["start"]
            count = shadow.find_element(By.ID, "count")
            count.clear()
            count.send_keys("2")
            print("PASS: actual toolbar click created the closed-shadow UI, flush with the top and right edges at 336px.", flush=True)
            shadow.find_element(By.ID, "start").click()
            monitor = enter_monitor(driver)
            wait_for(lambda: monitor_state(driver) == "running")
            assert_source_hidden(driver, source, monitor)
            wait_for(lambda: driver.find_element(By.ID, "detail").is_displayed()
                     and driver.find_element(By.ID, "detail").text.strip())
            assert driver.find_element(By.ID, "detail").text != driver.find_element(By.ID, "status").text
            wait_for(lambda: monitor_state(driver) == "finished", timeout=75)
            summary = driver.find_element(By.ID, "summary").text
            assert summary == localized["summary"], summary
            assert driver.find_element(By.ID, "status").text == localized["ready"]
            assert driver.find_element(By.ID, "json").text == localized["download"]
            assert_json_only(driver)
            native_message = driver.execute_script("""
              return window.wrappedJSObject.browser.i18n.getMessage(
                'collector_reading_replies', ['2', '10', '3/4']);
            """)
            assert native_message == localized["reading_replies"], native_message
            print(f"PASS: native Firefox UI locale {native_locale} selected the expected extension translations.", flush=True)
            assert_source_hidden(driver, source, monitor)
            print("PASS: source document.hidden stayed true while the real collector completed 2 parents and 4 replies.", flush=True)
            install_picker(driver, downloads)
            data = download(driver, downloads)
            assert data["counts"]["captured_threads"] == 2
            assert data["counts"]["captured_replies"] == 4
            assert [item["parent"]["text"] for item in data["threads"]] == ["Question summary 3", "Question summary 4"]
            assert data["threads"][0]["question"]["text"].startswith("Structured question")
            print("PASS: the single JSON control showed busy feedback while the real Firefox download request awaited its picker.", flush=True)

            # Close the monitor, then reopen it from a non-Slack tab. No data is
            # obtained from page globals or mocked extension APIs.
            blank = blank_tab(driver)
            driver.switch_to_window(monitor, focus=False)
            driver.close()
            driver.switch_to_window(blank, focus=True)
            assert driver.get_url() == "about:blank"
            click_action(driver, action_id)
            monitor = enter_monitor(driver)
            wait_for(lambda: monitor_state(driver) == "finished")
            assert driver.find_element(By.ID, "summary").text == localized["summary"]
            print("PASS: closing monitor and reopening through the toolbar on about:blank recovered the saved result.", flush=True)

            # Start a second run from the real source panel; stop it in the
            # monitor while Slack is still in the background.
            driver.find_element(By.ID, "focus-source").click()
            shadow = source_panel(driver, source)
            count = shadow.find_element(By.ID, "count")
            count.clear()
            count.send_keys("5")
            shadow.find_element(By.ID, "start").click()
            monitor = enter_monitor(driver)
            wait_for(lambda: monitor_state(driver) == "running")
            wait_for(lambda: int(driver.find_element(By.ID, "progress").get_attribute("value") or 0) >= 1)
            assert_source_hidden(driver, source, monitor)
            driver.find_element(By.ID, "stop").click()
            wait_for(lambda: monitor_state(driver) == "finished")
            assert driver.find_element(By.ID, "json").text == localized["partial"]
            partial = download(driver, downloads)
            assert partial["status"] == "stopped"
            assert 0 < partial["counts"]["captured_threads"] < 5
            print("PASS: Stop in monitor retained a partial export from the hidden Slack tab and saved valid JSON.", flush=True)

            # Reload the hidden source during another job after a checkpoint
            # is visible. The last captured work must survive that document.
            driver.find_element(By.ID, "focus-source").click()
            shadow = source_panel(driver, source)
            shadow.find_element(By.ID, "start").click()
            monitor = enter_monitor(driver)
            wait_for(lambda: monitor_state(driver) == "running")
            wait_for(lambda: int(driver.find_element(By.ID, "progress").get_attribute("value") or 0) >= 1)
            assert_source_hidden(driver, source, monitor)
            driver.switch_to_window(source, focus=False)
            driver.refresh()
            driver.switch_to_window(monitor, focus=False)
            wait_for(lambda: monitor_state(driver) == "interrupted")
            assert driver.find_element(By.ID, "json").is_enabled()
            print("PASS: reloading hidden Slack marked the run interrupted and retained a downloadable checkpoint.", flush=True)

            # Remove both old tabs entirely; storage must recover from only a
            # toolbar click on a fresh blank tab, and Clear must persist too.
            driver.switch_to_window(source, focus=False)
            driver.close()
            driver.switch_to_window(monitor, focus=False)
            driver.close()
            driver.switch_to_window(blank, focus=True)
            click_action(driver, action_id)
            monitor = enter_monitor(driver)
            wait_for(lambda: monitor_state(driver) == "interrupted")
            assert driver.find_element(By.ID, "json").is_enabled()
            assert driver.find_element(By.ID, "json").text == localized["partial"]
            interrupted = download(driver, downloads)
            assert interrupted["status"] != "complete"
            assert len(interrupted["threads"]) > 0
            assert interrupted["stop_reason"] in {"source_tab_reloaded", "source_tab_closed", "collector_unavailable"}
            driver.find_element(By.ID, "clear").click()
            wait_for(lambda: monitor_state(driver) == "empty")
            driver.refresh()
            wait_for(lambda: monitor_state(driver) == "empty")
            assert not driver.find_element(By.ID, "downloads").is_displayed()
            print("PASS: checkpoint survived closing Slack and monitor; reopening recovered it and Clear removed it persistently.", flush=True)
            chooser_calls = chrome(driver, "return window.__exporterTestPickerCalls;")
            assert len(chooser_calls) == 3
            assert all(call["mode"] == 1 for call in chooser_calls), chooser_calls
            assert all(call["filename"].endswith(".json") for call in chooser_calls), chooser_calls
            print(json.dumps({"browser": chrome(driver, "return Services.appinfo.version;"), "addon_id": ADDON_ID,
                              "native_locale": native_locale, "panel_edges": "top=0; right=0; width=336",
                              "local_fixture_requests": len(fixture.served), "downloaded_files": 3,
                              "hidden_source": True, "reload_checkpoint_recovery": True,
                              "progress_detail": True, "download_busy_feedback": True,
                              "native_file_picker": "test replacement; actual OS chooser not exercised",
                              "live_slack": False}), flush=True)
        except Exception:
            log.flush()
            print((folder / "firefox.log").read_text()[-4500:], flush=True)
            if driver:
                try:
                    print("PAGE", driver.get_url(), driver.execute_script("return document.body.innerText.slice(0,1000)"), flush=True)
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
