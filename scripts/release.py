"""Prepare or verify the version of the release relative to fetched main."""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = "origin/main"
RUNTIME = ("public", ":(top,glob)*.js", "package.json", "package-lock.json", "railway.toml")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def manifests(ref=None):
    def read(name):
        return json.loads(git("show", ref + ":" + name) if ref else (ROOT / name).read_text())

    pkg, lock = read("package.json"), read("package-lock.json")
    version = pkg["version"]
    if not re.fullmatch(r"(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}", version, re.ASCII):
        raise ValueError("Expected a numeric major.minor.patch version.")
    if lock["version"] != version or lock["packages"][""]["version"] != version:
        raise ValueError("Package and lockfile versions differ.")
    return pkg, lock


def release(prepare):
    base = manifests(BASE)[0]["version"]
    if not prepare and git("status", "--porcelain"):
        raise ValueError("Commit the candidate before checking the release.")
    pkg, lock = manifests(None if prepare else "HEAD")
    if not git("diff", "--name-only", BASE, "--", *RUNTIME) and not git(
            "ls-files", "--others", "--exclude-standard", "--", *RUNTIME):
        return base  # Same artifact, even if the planning branch moved.
    prefix, patch = base.rsplit(".", 1)
    expected = f"{prefix}.{int(patch) + 1}"
    if pkg["version"] == expected:
        return expected
    if not prepare or pkg["version"] != base:
        raise ValueError(f"Expected {expected} relative to {BASE}. Check the base and run npm run release:prepare.")
    pkg["version"] = lock["version"] = lock["packages"][""]["version"] = expected
    for name, data in (("package.json", pkg), ("package-lock.json", lock)):
        (ROOT / name).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    return expected


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["prepare", "check"])
    try:
        print("Version", release(parser.parse_args().action == "prepare"))
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
