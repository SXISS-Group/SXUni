"""Scan tracked text and Git patches locally. Reports locations and categories only."""
from pathlib import Path
import re
import subprocess
import sys

RULES = {
    "private-key": r"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----",
    "access-token": r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sk-(?:proj-)?[A-Za-z0-9_-]{32,}|AKIA[A-Z0-9]{16})\b",
    "credential-in-url": r"https?://[^/\s:@]+:[^/\s@]+@[^/\s]+",
}


def scan(root):
    def git(*args):
        return subprocess.check_output(["git", "-C", str(root), *args])

    def matches(data, location):
        for name, pattern in RULES.items():
            if re.search(pattern.encode(), data):
                print(f"{location}: {name}")
                yield name

    findings = 0
    for path in git("ls-files", "-z").decode().split("\0"):
        if not path or path == "tools/scan_release.py":
            continue
        data = (root / path).read_bytes()
        if b"\0" not in data:
            findings += len(list(matches(data, path)))
    changes = git("log", "--all", "--full-history", "--format=", "--no-ext-diff",
                  "--no-textconv", "-p", "--", ".", ":(exclude)tools/scan_release.py")
    findings += len(list(matches(changes, "Git history")))
    return findings


if __name__ == "__main__":
    sys.exit(bool(scan(Path(sys.argv[1]).resolve())))
