"""Run scoped fixture checks, verify release heads or describe a connector handoff."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
JOURNEYS = "create-replay long-brief generation conflicts enhance repeat vinyl browse rediscover reuse journey recovery shared lyrics late-art picker first-add visibility queued preferences sound-match sparkle ideas".split()


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def verify(journeys):
    logs = Path(tempfile.mkdtemp(prefix="station-checks-"))
    print("Private logs", logs, flush=True)
    tasks = [("docs", [sys.executable, "scripts/check.py"]),
             ("workflow", [sys.executable, "-m", "unittest", "discover", "-s", "scripts"]),
             ("app", ["npm", "test"])]
    tasks.extend((name, ["node", f"scripts/{name}.mjs"]) for name in dict.fromkeys(journeys))
    for name, command in tasks:
        start = time.monotonic()
        path = logs / (name + ".log")
        with path.open("w") as log:
            result = subprocess.run(command, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT,
                                    env={**os.environ, "CI": "1"})
        text = path.read_text(errors="replace")
        if result.returncode:
            raise SystemExit(f"{name} failed. See {path}")
        summary = re.findall(r"^(?:Checked \d+ documents|Ran \d+ tests? in [\d.]+s|ℹ (?:pass|skipped) \d+|"
                             r"(?:(?:Private frames in|Frames) )?/\S+|(?:binary|detailed) fixture ms to playable \d+)$",
                             text, re.MULTILINE)
        print(f"{name} OK {time.monotonic()-start:.1f}s", *summary, flush=True)


def gate(published):
    require(not git("status", "--porcelain"), "Commit or reconcile pending changes first.")
    git("fetch", "--quiet", "origin", "main", "staging")
    head, staging = git("rev-parse", "HEAD", "origin/staging").splitlines()
    if published:
        require(head == staging, "Published head differs. Inspect staging before merging.")
    else:
        require(git("merge-base", head, staging) == staging, "Staging moved. Sync and recheck.")
    subprocess.run(["npm", "run", "--silent", "release:check"], cwd=ROOT, check=True)
    print("Candidate", head)


def connector():
    # No file contents in the transcript. The caller reads the listed Git blobs.
    require(not git("status", "--porcelain"), "Only hand off a clean commit.")
    base, tree, candidate = git("rev-parse", "origin/staging", "origin/staging^{tree}", "HEAD^{tree}").splitlines()
    require(git("rev-list", "-1", "--parents", "HEAD").split()[1:] == [base],
            "Expected one reviewed commit on the fetched staging head.")
    changes = git("diff", "--name-status", "--no-renames", base, "HEAD").splitlines()
    require(changes, "No changes to publish.")
    files = []
    for line in changes:
        kind, path = line.split("\t", 1)
        require(re.fullmatch(r"[\w./-]+", path) and kind in ("A", "M", "D"),
                "Inspect unsupported path or change manually.")
        entry = git("ls-tree", "HEAD", "--", path).split()
        if entry:
            require(entry[0] in ("100644", "100755"), "Only regular files are supported.")
        files.append({"path": path, "mode": entry[0] if entry else "100644",
                      "type": "blob", "sha": entry[2] if entry else None})
    print(json.dumps({"expected_sha": base, "base_tree_sha": tree, "tree": candidate, "files": files}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    check = sub.add_parser("verify", help="App and workflow tests, then optional local browser journeys")
    check.add_argument("journeys", nargs="*", metavar="journey", help=", ".join(JOURNEYS))
    release = sub.add_parser("gate", help="Fetch and check a clean candidate. Never pushes or merges.")
    release.add_argument("--published", action="store_true", help="Require exact staged SHA before merge")
    sub.add_parser("connector", help="Print GitHub staging lease and tree metadata for a single commit")
    args = parser.parse_args()
    if args.command == "verify":
        require(set(args.journeys) <= set(JOURNEYS), "Unknown journey. See verify --help.")
        verify(args.journeys)
    elif args.command == "gate":
        gate(args.published)
    else:
        connector()


if __name__ == "__main__":
    main()
