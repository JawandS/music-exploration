"""Prepare or verify the version of the release relative to fetched main."""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = "origin/main"
LEVELS = ("breaking", "major", "minor")
RUNTIME = ("public", ":(top,glob)*.js", "package.json", "package-lock.json", "railway.toml")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def manifests(ref=None):
    def read(name):
        return json.loads(git("show", ref + ":" + name) if ref else (ROOT / name).read_text())

    pkg, lock = read("package.json"), read("package-lock.json")
    version = pkg["version"]
    if not isinstance(version, str) or not re.fullmatch(r"(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}", version, re.ASCII):
        raise ValueError("Expected a numeric breaking.major.minor version.")
    if lock["version"] != version or lock["packages"][""]["version"] != version:
        raise ValueError("Package and lockfile versions differ.")
    return pkg, lock


def increment(base, level):
    parts = [int(part) for part in base.split(".")]
    index = LEVELS.index(level)
    parts[index] += 1
    for lower in range(index + 1, len(parts)):
        parts[lower] = 0
    return ".".join(map(str, parts))


def release(prepare, level=None):
    base = manifests(BASE)[0]["version"]
    if not prepare and git("status", "--porcelain"):
        raise ValueError("Commit the candidate before checking the release.")
    pkg, lock = manifests(None if prepare else "HEAD")
    if not git("diff", "--name-only", BASE, "--", *RUNTIME) and not git(
            "ls-files", "--others", "--exclude-standard", "--", *RUNTIME):
        return base  # Same artifact, even if the planning branch moved.
    allowed = {impact: increment(base, impact) for impact in LEVELS}
    current = pkg["version"]
    if current in allowed.values():
        if level and current != allowed[level]:
            raise ValueError(f"Already prepared {current}. Reconcile the batch level before changing versions.")
        return current
    if not prepare or current != base:
        raise ValueError(f"Expected one increment from {BASE} ({base}). Check the base and run npm run release:prepare.")
    expected = allowed[level or "minor"]
    pkg["version"] = lock["version"] = lock["packages"][""]["version"] = expected
    for name, data in (("package.json", pkg), ("package-lock.json", lock)):
        (ROOT / name).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    return expected


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("action", choices=["prepare", "check"])
    parser.add_argument("--level", choices=LEVELS, help="Impact for preparation (default minor for a new batch)")
    args = parser.parse_args()
    if args.action == "check" and args.level:
        parser.error("--level is only valid for prepare")
    try:
        print("Version", release(args.action == "prepare", args.level))
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
