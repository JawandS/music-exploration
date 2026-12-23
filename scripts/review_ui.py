"""Local UI handoff shared by linked worktrees. No screenshots go into Git."""
import argparse
import json
import os
import re
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Include the guest page and all code that can change the rendered result.
UI = ("public", "library.js")
RUNTIME = ("public", ":(top,glob)*.js", "package.json", "package-lock.json")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def revision(ref):
    return git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}")


def key(sha):
    # A planning-only commit or the PR merge may change HEAD without changing the app.
    tree = "\n".join(line for line in git("ls-tree", "-r", sha).splitlines()
                     if re.match(r"public/|[^/]+\.js$|package(-lock)?\.json$", line.split("\t", 1)[1]))
    return subprocess.check_output(["git", "hash-object", "--stdin"], cwd=ROOT,
                                   input=tree, text=True).strip()


def receipt(sha):
    common = git("rev-parse", "--path-format=absolute", "--git-common-dir")
    return Path(common) / "music-planning" / "ui" / (key(sha) + ".json")


def verify(base, candidate, clean=False):
    old, new = revision(base), revision(candidate)
    if clean and git("status", "--porcelain", "--", *RUNTIME):
        raise ValueError("Commit or reconcile pending runtime edits before release.")
    if not git("diff", "--name-only", old, new, "--", *UI):
        return "No UI change."
    path = receipt(new)
    if not path.is_file():
        raise ValueError(f"Missing UI review for {new[:12]}. Follow docs/ui-review.md before merge or close.")
    record = json.loads(path.read_text())
    if (key(revision(record["revision"])) != key(new) or not record["finding"].strip()
            or len(set(record["frames"])) < 2
            or not {320, 390}.issubset(record["widths"])):
        raise ValueError("Incomplete UI review. Inspect this candidate again.")
    return "UI review matches " + new[:12]


def approve(candidate, screens, finding):
    if not re.fullmatch(r"[a-f0-9]{7,40}", candidate):
        raise ValueError("Use the committed candidate SHA from the review handoff.")
    sha = revision(candidate)
    widths = set()
    evidence = []
    for screen in screens:
        with screen.open("rb") as f:
            header = f.read(24)
        if len(header) != 24 or header[:16] != b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR":
            raise ValueError(f"Expected a PNG viewport capture: {screen.name}")
        width, height = struct.unpack(">II", header[16:])
        if height >= 480:
            widths.add(width)
        evidence.append(git("hash-object", "--no-filters", "--", str(screen.resolve())))
    if not {320, 390}.issubset(widths):
        raise ValueError("Include 320 and 390px phone viewport PNGs at device scale 1.")
    if not finding.strip():
        raise ValueError("Record the observed listener journey and what changed.")
    path = receipt(sha)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as f:
        json.dump(dict(revision=sha, widths=sorted(widths), frames=evidence, finding=finding), f)
    os.replace(f.name, path)
    print("Recorded local UI review for", sha)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    check = actions.add_parser("check")
    check.add_argument("base")
    check.add_argument("candidate")
    accept = actions.add_parser("approve", help="Reviewer only, after inspecting the committed candidate.")
    accept.add_argument("candidate")
    accept.add_argument("--finding", required=True)
    accept.add_argument("screens", type=Path, nargs="+")
    args = parser.parse_args()
    if args.action == "check":
        print(verify(args.base, args.candidate, clean=True))
    else:
        approve(args.candidate, args.screens, args.finding)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as exc:
        sys.exit(str(exc))
