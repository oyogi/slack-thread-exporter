#!/usr/bin/env python3
"""Create an installable Firefox ZIP and a source ZIP; never include user data."""
from pathlib import Path
import json
import re
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / "extension"
OUTPUT = ROOT / "dist"


def source_files():
    """Use the reviewed Git index when present; exclude generated/user files."""
    allowed_roots = {"extension", "tests", "scripts", "examples"}
    allowed_top = {".gitignore", "README.md", "README.en.md", "LICENSE", "DEVELOPMENT.md", "VALIDATION.md", "CHANGELOG.md", "package.json", "package-lock.json"}
    allowed_suffixes = {".js", ".cjs", ".py", ".svg", ".json", ".md", ".txt", ".html", ".css"}
    if (ROOT / ".git").exists():
        names = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
        candidates = [ROOT / name for name in names if name]
    else:
        candidates = list(ROOT.rglob("*"))
    files = []
    for file in candidates:
        if not file.is_file():
            continue
        relative = file.relative_to(ROOT)
        if str(relative) in allowed_top:
            files.append(file)
        elif relative.parts[0] in allowed_roots and file.suffix in allowed_suffixes:
            if file.suffix in {".html", ".css"} and str(relative) not in {"extension/monitor.html", "extension/monitor.css"}:
                continue
            if any(part.startswith(".") or part in {"__pycache__", "node_modules", "test-artifacts", "exports", "snapshots", "private"} for part in relative.parts):
                continue
            files.append(file)
    return sorted(files)


def main():
    manifest = json.loads((EXTENSION / "manifest.json").read_text())
    assert manifest["manifest_version"] == 3
    assert manifest["name"] == "__MSG_appName__"
    assert manifest["default_locale"] == "en"
    for locale in ("en", "pt_BR"):
        messages = json.loads((EXTENSION / "_locales" / locale / "messages.json").read_text())
        assert messages["appName"]["message"]
    version = manifest["version"]
    assert re.fullmatch(r"\d+\.\d+\.\d+", version)
    sources = source_files()
    OUTPUT.mkdir(exist_ok=True)
    addon = OUTPUT / f"slack-thread-exporter-firefox-v{version}.zip"
    with zipfile.ZipFile(addon, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for file in sources:
            if file.is_relative_to(EXTENSION):
                archive.write(file, file.relative_to(EXTENSION))
        for name in ("README.md", "README.en.md", "LICENSE", "DEVELOPMENT.md", "VALIDATION.md", "CHANGELOG.md"):
            archive.write(ROOT / name, name)
    source = OUTPUT / f"slack-thread-exporter-source-v{version}.zip"
    with zipfile.ZipFile(source, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for file in sources:
            archive.write(file, Path("slack-thread-exporter") / file.relative_to(ROOT))
    for file in (addon, source):
        with zipfile.ZipFile(file) as archive:
            assert archive.testzip() is None
        print(f"{file.name}: {file.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
