#!/usr/bin/env python3
"""Add or replace one Hubblarr version in an AltStore source file.

The release workflow runs this after uploading the IPA. Keeping it in the
repository makes the source reproducible and lets a maintainer dry-run the
update locally.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import pathlib
import re
import sys

SEMVER = re.compile(r"^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", required=True, help="Marketing version, for example 0.2.0")
    parser.add_argument("--url", required=True, help="Direct download URL for the IPA")
    parser.add_argument("--size", required=True, type=int, help="IPA size in bytes")
    parser.add_argument("--notes", default="", help="Release notes shown in AltStore")
    parser.add_argument("--notes-file", help="Read release notes from this file instead of --notes")
    parser.add_argument("--date", help="ISO-8601 release time; defaults to now (UTC)")
    parser.add_argument("--min-os", default="17.0", help="Minimum iOS version")
    parser.add_argument("--file", default="ios/altstore.json", help="Path to the source JSON")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    version = args.version.lstrip("v")
    if not SEMVER.match(version):
        print(f"error: '{args.version}' is not a semantic version", file=sys.stderr)
        return 1
    if args.size <= 0:
        print("error: --size must be positive", file=sys.stderr)
        return 1

    notes = args.notes
    if args.notes_file:
        notes = pathlib.Path(args.notes_file).read_text(encoding="utf-8").strip()
    lines = []
    for line in notes.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        lines.append(stripped[2:] if stripped.startswith("- ") else stripped)
    notes = "\n".join(lines).strip() or f"Hubblarr iOS {version}"
    released = args.date or dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    path = pathlib.Path(args.file)
    try:
        source = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        print(f"error: could not read {path}: {error}", file=sys.stderr)
        return 1

    apps = source.get("apps")
    if not isinstance(apps, list) or not apps:
        print("error: source has no apps array", file=sys.stderr)
        return 1

    app = next((item for item in apps if item.get("bundleIdentifier") == "dev.giraycoskun.hubblarr"), None)
    if app is None:
        print("error: source does not contain dev.giraycoskun.hubblarr", file=sys.stderr)
        return 1

    entry = {
        "downloadURL": args.url,
        "size": args.size,
        "version": version,
        "date": released,
        "localizedDescription": notes,
        "minOSVersion": args.min_os,
    }
    versions = [
        item
        for item in app.get("versions", [])
        if isinstance(item, dict) and str(item.get("version", "")).lstrip("v") != version
    ]
    versions.insert(0, entry)
    app["versions"] = versions

    path.write_text(json.dumps(source, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"updated {path}: {version} ({args.size} bytes, {len(versions)} version(s))")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
