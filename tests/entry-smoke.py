#!/usr/bin/env python3
"""Real Firefox toolbar -> extension sandbox -> local Markdown/JSON downloads.

Requires marionette_driver (pip) and an installed Firefox binary. FIREFOX_PATH
can select Firefox; otherwise the project's Playwright Firefox is used.
Only an invented Slack fixture is served. An isolated proxy handles Slack
locally and refuses every other destination; it never forwards Internet traffic.
The OS file chooser is replaced by a test-only picker returning a temporary
path. Firefox's extension download API and disk writes remain real.
"""
import argparse
from datetime import datetime, timedelta, timezone
import http.server
import json
import os
from pathlib import Path
import select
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
          callback.done(Ci.nsIFilePicker.returnOK);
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--firefox", default=os.environ.get("FIREFOX_PATH"))
    args = parser.parse_args()
    binary = args.firefox or subprocess.check_output(
        ["node", "-e", "process.stdout.write(require('playwright').firefox.executablePath())"], cwd=ROOT, text=True)
    assert Path(binary).is_file(), "Install Playwright Firefox or set FIREFOX_PATH."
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
            addon = folder / "extension.zip"
            with zipfile.ZipFile(addon, "w", zipfile.ZIP_DEFLATED) as archive:
                for file in (ROOT / "extension").rglob("*"):
                    if file.is_file():
                        archive.write(file, file.relative_to(ROOT / "extension"))
            assert Addons(driver).install(str(addon), temp=True) == ADDON_ID
            driver.navigate(URL)
            wait_for(lambda: driver.find_element(By.CSS_SELECTOR, '.p-message_pane [data-qa="message_container"]'))
            assert driver.get_url() == URL
            print("PASS: real temporary add-on installed; synthetic Slack loaded through local-only proxy.", flush=True)
            action_id = chrome(driver, r"""
              const id = arguments[0].replace(/[^a-zA-Z0-9_-]/g, '_') + '-browser-action';
              CustomizableUI.addWidgetToArea(id, CustomizableUI.AREA_NAVBAR);
              return id;
            """, [ADDON_ID])
            with driver.using_context("chrome"):
                wait_for(lambda: driver.find_element(By.ID, action_id))
                node = driver.find_element(By.CSS_SELECTOR, f'#{action_id} .unified-extensions-item-action-button')
                node.click()
            host = wait_for(lambda: driver.find_element(By.ID, "slack-thread-exporter-panel"))
            shadow = host.shadow_root
            count = shadow.find_element(By.ID, "count")
            count.clear()
            count.send_keys("2")
            print("PASS: actual toolbar click ran background injection and created the closed-shadow UI.", flush=True)
            shadow.find_element(By.ID, "start").click()
            wait_for(lambda: not shadow.find_element(By.ID, "downloads").get_attribute("hidden"), timeout=50)
            summary = shadow.find_element(By.ID, "summary").text
            assert "2" in summary and "4" in summary, summary
            install_picker(driver, downloads)
            shadow.find_element(By.ID, "json").click()
            json_file = wait_for(lambda: next(iter(downloads.glob("*.json")), None), timeout=20)
            data = json.loads(json_file.read_text())
            assert data["counts"]["captured_threads"] == 2
            assert data["counts"]["captured_replies"] == 4
            assert data["threads"][0]["question"]["text"].startswith("Structured question")
            shadow.find_element(By.ID, "markdown").click()
            markdown_file = wait_for(lambda: next(iter(downloads.glob("*.md")), None), timeout=20)
            assert "Structured question" in markdown_file.read_text()
            print("PASS: production download messages, background Blob URLs and Firefox downloads API saved valid JSON and Markdown.", flush=True)
            shadow.find_element(By.ID, "minimize").click()
            with driver.using_context("chrome"):
                driver.find_element(By.CSS_SELECTOR, f'#{action_id} .unified-extensions-item-action-button').click()
            wait_for(lambda: shadow.find_element(By.ID, "json").is_displayed())
            assert len(driver.find_elements(By.ID, "slack-thread-exporter-panel")) == 1
            print("PASS: toolbar reopened the existing completed export without duplicate UI or data loss.", flush=True)
            count.clear()
            count.send_keys("5")
            before = set(downloads.glob("*.json"))
            shadow.find_element(By.ID, "start").click()
            wait_for(lambda: int(shadow.find_element(By.ID, "progress").get_attribute("value") or 0) >= 1)
            shadow.find_element(By.ID, "stop").click()
            wait_for(lambda: shadow.find_element(By.ID, "json").is_displayed())
            shadow.find_element(By.ID, "json").click()
            partial_file = wait_for(lambda: next(iter(set(downloads.glob("*.json")) - before), None))
            partial = json.loads(partial_file.read_text())
            assert partial["status"] == "stopped"
            assert 0 < partial["counts"]["captured_threads"] < 5
            print("PASS: actual Stop preserved a partial result and its JSON was saved by Firefox.", flush=True)
            chooser_calls = chrome(driver, "return window.__exporterTestPickerCalls;")
            assert len(chooser_calls) == 3
            assert all(call["mode"] == 1 for call in chooser_calls), chooser_calls
            print(json.dumps({"browser": chrome(driver, "return Services.appinfo.version;"), "addon_id": ADDON_ID,
                              "local_fixture_requests": len(fixture.served), "downloaded_files": 3,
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
