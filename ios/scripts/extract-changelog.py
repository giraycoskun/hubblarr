#!/usr/bin/env python3
"""Print one version's section from ios/CHANGELOG.md."""

from __future__ import annotations

import pathlib
import re
import sys


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: extract-changelog.py <version> <changelog>", file=sys.stderr)
        return 2
    version = sys.argv[1].lstrip("v")
    path = pathlib.Path(sys.argv[2])
    lines = path.read_text(encoding="utf-8").splitlines()

    heading = re.compile(rf"^##\s+\[{re.escape(version)}\](?:\s|$)")
    collected: list[str] = []
    in_section = False
    for line in lines:
        if heading.match(line):
            in_section = True
            continue
        if in_section and re.match(r"^##\s+\[", line):
            break
        if in_section:
            collected.append(line)

    body = "\n".join(collected).strip()
    if not body:
        print(
            f"error: ios/CHANGELOG.md has no non-empty '## [{version}]' section",
            file=sys.stderr,
        )
        return 1
    print(body)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
