'''Check release payloads for build paths and common secret formats.'''
import argparse
import os
from pathlib import Path
import re
import sys
import zipfile


RULES = {
    "Windows user source path": rb"(?i)[a-z]:[\\/](?:Users|Documents and Settings)[\\/][^\\/\x00\r\n ]+[\\/]",
    "Unix user source path": rb"(?i)/(?:home|Users)/[^/\x00\r\n ]+/(?:\.cargo|\.rustup|projects|workspace|appdata)/",
    "Private key": rb"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----",
    "Access token": rb"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sk-(?:proj-)?[A-Za-z0-9_-]{32,}|AKIA[A-Z0-9]{16})\b",
    "Credential URL": rb"https?://[^/\s:@\x00]+:[^/\s@\x00]+@[^/\s\x00]+",
}


def audit(data, label, prefixes):
    failed = False
    for name, pattern in RULES.items():
        count = len(set(match.group() for match in re.finditer(pattern, data)))
        if count:
            print(f"{label}: {name} ({count} distinct matches)")
            failed = True
    lower = data.lower()
    for name, value in prefixes.items():
        for prefix in {value.replace("\\", "/"), value.replace("/", "\\")}:
            if any(prefix.lower().encode(codec) in lower for codec in ("utf-8", "utf-16le")):
                print(f"{label}: {name}")
                failed = True
                break
    return failed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifacts", nargs="+", type=Path)
    args = parser.parse_args()
    prefixes = {"Build workspace": str(Path(__file__).resolve().parent.parent)}
    prefixes.update({key: os.environ[key] for key in ("USERPROFILE", "CARGO_HOME", "RUSTUP_HOME") if os.environ.get(key)})
    failed = False
    for path in args.artifacts:
        failed |= audit(path.read_bytes(), path.name, prefixes)
        if path.suffix.lower() == ".apk":
            with zipfile.ZipFile(path) as apk:
                if apk.comment or any(entry.comment for entry in apk.infolist()):
                    print(f"{path.name}: unexpected ZIP comments")
                    failed = True
                for entry in apk.infolist():
                    failed |= audit(apk.read(entry), entry.filename, prefixes)
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
