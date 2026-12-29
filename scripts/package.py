#!/usr/bin/env python3
"""Create reproducible Firefox, source, and AMO submission ZIPs from project files."""
from pathlib import Path
import hashlib
import json
import re
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / "extension"
OUTPUT = ROOT / "dist"
SCREENSHOTS = ("publishing/assets/01-controls-en.png", "publishing/assets/02-partial-pt-BR.png")


def source_files():
    """Use the reviewed Git index when present; exclude generated/user files."""
    allowed_roots = {"extension", "tests", "scripts", "examples", "publishing"}
    allowed_top = {
        ".gitignore", "ACCESSIBILITY.md", "AGENTS.md", "CHANGELOG.md", "CODE_OF_CONDUCT.md",
        "CONTRIBUTING.md", "DEVELOPMENT.md", "LICENSE", "PRIVACY.md", "PUBLISHING.md",
        "README.md", "README.en.md", "SECURITY.md", "VALIDATION.md", "package.json", "package-lock.json",
    }
    repository_files = {
        ".github/workflows/ci.yml",
        ".github/ISSUE_TEMPLATE/bug.yml", ".github/ISSUE_TEMPLATE/config.yml",
        ".github/ISSUE_TEMPLATE/feature.yml", ".github/PULL_REQUEST_TEMPLATE.md",
    }
    readme_captures = {
        f"docs/{view}-{locale}{theme}.png"
        for view in ("settings", "progress")
        for locale in ("en", "pt_BR")
        for theme in ("", "-dark")
    }
    allowed_paths = allowed_top | repository_files | readme_captures
    allowed_suffixes = {".js", ".cjs", ".py", ".svg", ".png", ".json", ".md", ".txt"}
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
        if relative.as_posix() in SCREENSHOTS:
            continue
        if relative.as_posix() in allowed_paths:
            files.append(file)
        elif relative.parts[0] in allowed_roots and file.suffix in allowed_suffixes:
            if file.suffix == ".png" and relative.parts[:2] not in {("extension", "icons"), ("publishing", "assets")}:
                continue
            if any(part.startswith(".") or part in {"__pycache__", "node_modules", "test-artifacts", "exports", "snapshots", "private"} for part in relative.parts):
                continue
            files.append(file)
    return sorted(files)


def write_archive(destination, entries):
    """Fix timestamps, order, and file modes so filesystem metadata cannot leak."""
    with zipfile.ZipFile(destination, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        seen = set()
        for file, archive_name in sorted(entries, key=lambda entry: str(entry[1])):
            name = str(archive_name).replace("\\", "/")
            if name in seen or name.startswith("/") or ".." in Path(name).parts:
                raise ValueError(f"Invalid or duplicate archive path: {name}")
            seen.add(name)
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, file.read_bytes(), compresslevel=9)
    with zipfile.ZipFile(destination) as archive:
        if archive.testzip() is not None:
            raise ValueError(f"Corrupt archive: {destination.name}")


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
    if EXTENSION / "manifest.json" not in sources:
        raise ValueError("manifest.json is missing from the source list; review and add new files to Git before packaging.")
    OUTPUT.mkdir(exist_ok=True)
    addon = OUTPUT / f"slack-thread-exporter-firefox-v{version}.zip"
    addon_entries = [(file, file.relative_to(EXTENSION)) for file in sources if file.is_relative_to(EXTENSION)]
    addon_entries.append((ROOT / "LICENSE", "LICENSE"))
    write_archive(addon, addon_entries)
    source = OUTPUT / f"slack-thread-exporter-source-v{version}.zip"
    write_archive(source, [(file, Path("slack-thread-exporter") / file.relative_to(ROOT)) for file in sources])
    submission = OUTPUT / f"slack-thread-exporter-amo-v{version}.zip"
    submission_entries = [(addon, addon.name), (source, source.name)]
    submission_entries.extend((ROOT / name, name) for name in ("PUBLISHING.md", "PRIVACY.md", "LICENSE", "VALIDATION.md"))
    submission_entries.extend((file, file.relative_to(ROOT)) for file in sources if file.is_relative_to(ROOT / "publishing"))
    for name in SCREENSHOTS:
        if (ROOT / name).is_file():
            submission_entries.append((ROOT / name, name))
        else:
            print(f"Listing screenshot missing: {name}; run scripts/capture-listing.py before submission.")
    write_archive(submission, submission_entries)
    hashes = []
    for file in (addon, source, submission):
        checksum = hashlib.sha256(file.read_bytes()).hexdigest()
        hashes.append(f"{checksum}  {file.name}")
        print(f"{file.name}: {file.stat().st_size:,} bytes; sha256 {checksum}")
    (OUTPUT / "SHA256SUMS.txt").write_text("\n".join(hashes) + "\n")


if __name__ == "__main__":
    main()
