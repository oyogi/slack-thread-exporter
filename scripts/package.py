#!/usr/bin/env python3
"""Create an installable Firefox ZIP and a source ZIP; never include user data."""
from pathlib import Path
import json
import zipfile

ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / "extension"
OUTPUT = ROOT / "dist"


def main():
    manifest = json.loads((EXTENSION / "manifest.json").read_text())
    assert manifest["manifest_version"] == 3
    assert manifest["name"] == "Slack Thread Exporter"
    OUTPUT.mkdir(exist_ok=True)
    addon = OUTPUT / "slack-thread-exporter-firefox.zip"
    with zipfile.ZipFile(addon, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for file in sorted(EXTENSION.rglob("*")):
            if file.is_file():
                archive.write(file, file.relative_to(EXTENSION))
        archive.write(ROOT / "README.md", "README.md")
    source = OUTPUT / "slack-thread-exporter-source.zip"
    with zipfile.ZipFile(source, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for folder in ("extension", "tests", "scripts", "examples"):
            for file in sorted((ROOT / folder).rglob("*")):
                if file.is_file() and "__pycache__" not in file.parts:
                    archive.write(file, Path("slack-thread-exporter") / file.relative_to(ROOT))
        for name in ("README.md", "VALIDATION.md", "package.json", "package-lock.json"):
            file = ROOT / name
            if file.is_file():
                archive.write(file, Path("slack-thread-exporter") / name)
    for file in (addon, source):
        with zipfile.ZipFile(file) as archive:
            assert archive.testzip() is None
        print(f"{file.name}: {file.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
